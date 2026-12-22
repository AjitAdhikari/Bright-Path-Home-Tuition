-- ╔══════════════════════════════════════════════════════════════════╗
-- ║ 0004 — Keep every field the parent sends, and validate at the edge. ║
-- ║                                                                     ║
-- ║ QA findings fixed here:                                             ║
-- ║   • Area was silently dropped unless it matched one of the seeded   ║
-- ║     `areas` rows (e.g. "Dharan" → NULL). Free text is now stored in ║
-- ║     requests.area_text; area_id is still resolved when it matches.  ║
-- ║   • "Anything else?" notes were filed as an admin call note. They   ║
-- ║     now live on requests.notes (backfilled from the old rows).      ║
-- ║   • Budget accepted decimals. Whole rupees, 1,000–5,00,000 only.    ║
-- ║   • Anyone holding the public anon key could call                  ║
-- ║     submit_tuition_request or insert into `requests` directly,      ║
-- ║     skipping validation and rate limits. Both paths are closed: the ║
-- ║     RPC is service-role only (called from the server action), and   ║
-- ║     the public insert policies are dropped.                         ║
-- ║   • A Home request whose area matched no known area was matched to  ║
-- ║     tutors anywhere in the country. It now gets no automatic        ║
-- ║     matches; an admin hand-picks from the case page instead.        ║
-- ║                                                                     ║
-- ║ Safe to run once on an existing database. Not destructive: it only  ║
-- ║ adds columns, copies notes, adds a NOT VALID check (old rows are    ║
-- ║ left alone) and replaces functions.                                 ║
-- ╚══════════════════════════════════════════════════════════════════╝

-- ── 1. New columns ──────────────────────────────────────────────────
alter table requests
  add column if not exists area_text text,
  add column if not exists notes     text;

comment on column requests.area_text is
  'Area / tole exactly as the parent typed it. area_id is set only when it matches a known area.';
comment on column requests.notes is
  'The parent''s "Anything else?" text from the request form. Plain text; render escaped.';

-- Backfill notes: submit_tuition_request used to write them to case_notes
-- with no admin_id (admin call notes always carry one).
update requests r
   set notes = cn.note
  from (
    select distinct on (request_id) request_id, note
      from case_notes
     where admin_id is null
     order by request_id, created_at
  ) cn
 where cn.request_id = r.id
   and r.notes is null;

-- Whole rupees within a sane range. NOT VALID: enforced for new/updated rows
-- only, so historical rows (e.g. a rounded 8001) don't block the migration.
alter table requests drop constraint if exists requests_budget_whole;
alter table requests
  add constraint requests_budget_whole
  check (budget is null or (budget = trunc(budget) and budget between 1000 and 500000))
  not valid;

-- ── 2. Close the direct-write paths ─────────────────────────────────
-- Requests are only created through submit_tuition_request (SECURITY
-- DEFINER), so these anon/auth insert policies are not needed by the app.
drop policy if exists requests_insert_public on requests;
drop policy if exists rs_insert_public       on request_subjects;

-- ── 3. Parent-facing matcher: respect area for Home tuition ─────────
create or replace function match_tutors(p_request uuid)
returns table (
  user_id uuid, full_name text, bio text, education text, experience_years int,
  gender text, photo_path text, teaches_online boolean, rating_avg numeric,
  matched_subjects bigint, from_fee numeric, subjects text[]
)
language sql stable security definer set search_path = public as $$
  with req as (select * from requests where id = p_request),
  lvl as (select l.id from levels l, req where l.name = req.child_grade)
  select
    tp.user_id, p.full_name, tp.bio, tp.education, tp.experience_years,
    tp.gender, tp.photo_path, tp.teaches_online, tp.rating_avg,
    count(distinct ts.subject_id)              as matched_subjects,
    min(ts.monthly_fee)                        as from_fee,
    array_agg(distinct s.name order by s.name) as subjects
  from req
  join tutor_profiles tp on tp.verification_status = 'approved'
  join profiles p on p.id = tp.user_id
  join tutor_subjects ts
    on ts.tutor_id = tp.user_id
   and ts.subject_id in (select subject_id from request_subjects where request_id = p_request)
   and (not exists (select 1 from lvl) or ts.level_id = (select id from lvl))
  join subjects s on s.id = ts.subject_id
  where (req.gender_pref = 'any' or lower(tp.gender) = req.gender_pref::text)
    and (req.budget is null or ts.monthly_fee <= req.budget)
    and (case
           when req.mode = 'online' then tp.teaches_online
           -- Home tuition in an area we don't cover yet: no automatic match.
           -- (Previously TRUE, which matched tutors anywhere in Nepal.)
           when req.area_id is null then false
           else exists (select 1 from tutor_areas ta
                         where ta.tutor_id = tp.user_id and ta.area_id = req.area_id)
         end)
  group by tp.user_id, p.full_name, tp.bio, tp.education, tp.experience_years,
           tp.gender, tp.photo_path, tp.teaches_online, tp.rating_avg
  order by matched_subjects desc, tp.rating_avg desc nulls last, from_fee asc
  limit 20;
$$;

-- ── 4. submit_tuition_request: keep all fields, validate, throttle ──
drop function if exists submit_tuition_request(
  text, text, text, text, text[], text, text, text, numeric, text, text
);

create function submit_tuition_request(
  p_parent_id uuid,
  p_contact_name text, p_phone text, p_child_grade text, p_board text,
  p_subjects text[], p_area text, p_full_address text, p_mode text,
  p_budget numeric, p_gender_pref text, p_notes text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_area    text := btrim(coalesce(p_area, ''));
  v_name    text := btrim(coalesce(p_contact_name, ''));
  v_area_id int;
  v_request uuid;
  v_matches jsonb;
begin
  -- Defence in depth. The server action already validated with the shared
  -- zod schema (lib/validation.ts); these mirror its rules.
  if char_length(v_name) not between 2 and 80 then
    raise exception 'invalid contact_name' using errcode = '22023';
  end if;
  if coalesce(p_phone, '') !~ '^9[678][0-9]{8}$' then
    raise exception 'invalid phone' using errcode = '22023';
  end if;
  if char_length(v_area) not between 2 and 120 then
    raise exception 'invalid area' using errcode = '22023';
  end if;
  if p_budget is null or p_budget <> trunc(p_budget)
     or p_budget not between 1000 and 500000 then
    raise exception 'invalid budget' using errcode = '22023';
  end if;
  if coalesce(array_length(p_subjects, 1), 0) = 0 then
    raise exception 'invalid subjects' using errcode = '22023';
  end if;
  if char_length(coalesce(p_notes, '')) > 1000
     or char_length(coalesce(p_full_address, '')) > 300 then
    raise exception 'field too long' using errcode = '22023';
  end if;

  -- Per-phone throttle: at most 5 requests per 10 minutes. Lives in the DB so
  -- it holds across every server instance (the IP limiter is per-instance).
  if (select count(*) from requests
       where phone = p_phone and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select a.id into v_area_id
    from areas a where v_area ilike '%' || a.name || '%'
   order by length(a.name) desc limit 1;

  insert into requests (
    parent_id, contact_name, phone, child_grade, board, area_id, area_text,
    full_address, mode, budget, gender_pref, notes, status
  ) values (
    p_parent_id, v_name, p_phone, p_child_grade, nullif(p_board, ''),
    v_area_id, v_area, nullif(btrim(coalesce(p_full_address, '')), ''),
    lower(p_mode)::tuition_mode, p_budget, lower(p_gender_pref)::gender_pref,
    nullif(btrim(coalesce(p_notes, '')), ''), 'new'
  ) returning id into v_request;

  insert into request_subjects (request_id, subject_id)
  select v_request, s.id from subjects s where s.name = any (p_subjects)
  on conflict do nothing;

  select coalesce(jsonb_agg(to_jsonb(m)), '[]'::jsonb) into v_matches
    from match_tutors(v_request) m;

  return jsonb_build_object('request_id', v_request, 'matches', v_matches);
end; $$;

-- Service role only. The default privileges in 0001 would otherwise hand
-- EXECUTE to anon/authenticated, letting anyone bypass the server action.
revoke all on function submit_tuition_request(
  uuid, text, text, text, text, text[], text, text, text, numeric, text, text
) from public, anon, authenticated;
grant execute on function submit_tuition_request(
  uuid, text, text, text, text, text[], text, text, text, numeric, text, text
) to service_role;
