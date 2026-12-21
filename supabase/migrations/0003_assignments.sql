-- ╔══════════════════════════════════════════════════════════════════╗
-- ║ 0003 — Final tutor assignment + parent notification tracking.       ║
-- ║                                                                     ║
-- ║ Adds the authoritative "assign a tutor" surface the app was missing:║
-- ║   • notification_deliveries — idempotent, cross-channel tracking    ║
-- ║   • assignment_history      — audit trail across (re)assignments    ║
-- ║   • assigned_tutor_profile  — parent-safe complete profile (no URLs) ║
-- ║                                                                     ║
-- ║ Depends on 0001 (matches, requests, tutor_* tables, is_admin()).     ║
-- ╚══════════════════════════════════════════════════════════════════╝

-- ── Notification deliveries ─────────────────────────────────────────
-- One row per (assignment, channel, type). Retries and double-clicks
-- UPDATE the existing row (see the unique index), so a parent is never
-- notified twice for the same assignment on the same channel.
create table if not exists notification_deliveries (
  id                  uuid primary key default gen_random_uuid(),
  match_id            uuid not null references matches(id) on delete cascade,  -- the assignment
  request_id          uuid references requests(id) on delete set null,
  parent_id           uuid references profiles(id) on delete set null,
  tutor_id            uuid references profiles(id) on delete set null,
  channel             text not null,   -- 'email' | 'whatsapp'
  type                text not null,   -- 'tutor_assigned' | 'tutor_replaced'
  -- queued | sent | delivered | failed | skipped | not_configured | manual_pending | manual_sent
  status              text not null default 'queued',
  provider_message_id text,
  attempt_count       int  not null default 0,
  error               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  sent_at             timestamptz
);

create unique index if not exists uq_notification_delivery
  on notification_deliveries (match_id, channel, type);
create index if not exists idx_nd_request on notification_deliveries(request_id);

-- ── Assignment history ──────────────────────────────────────────────
-- Append-only trail so the admin can see how a case's tutor changed over
-- time (initial assignment, replacement, and the release of a prior tutor).
create table if not exists assignment_history (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references requests(id) on delete cascade,
  match_id    uuid references matches(id) on delete set null,
  tutor_id    uuid references profiles(id) on delete set null,
  action      text not null,          -- 'assigned' | 'replaced' | 'released'
  note        text,
  changed_by  uuid references profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists idx_ah_request on assignment_history(request_id);

-- ── RLS ─────────────────────────────────────────────────────────────
-- Both tables are internal operational data: admin-only. The admin panel
-- writes and reads them with the admin's own session (RLS admin policy).
alter table notification_deliveries enable row level security;
alter table assignment_history      enable row level security;

drop policy if exists nd_admin on notification_deliveries;
drop policy if exists ah_admin on assignment_history;
create policy nd_admin on notification_deliveries
  for all using (is_admin()) with check (is_admin());
create policy ah_admin on assignment_history
  for all using (is_admin()) with check (is_admin());

-- ── Parent-facing complete tutor profile ────────────────────────────
-- SECURITY DEFINER so a parent can read their ASSIGNED tutor's full,
-- shareable profile in one call without being granted broad read access to
-- tutor_qualifications / tutor_experiences / tutor_documents.
--
-- Authorisation is enforced INSIDE the function: the caller must own the
-- request (or be an admin) AND the request must have a 'chosen' match.
--
-- Document data is METADATA ONLY (doc_type, file_name, review_status). No
-- storage_path and no signed/public URL ever leaves this function, so a
-- private document can never be exposed through the parent dashboard.
create or replace function assigned_tutor_profile(p_request uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_tutor uuid;
  v_match uuid;
  v_fee   numeric;
  v_result jsonb;
begin
  select m.tutor_id, m.id, m.proposed_fee
    into v_tutor, v_match, v_fee
    from matches m
    join requests r on r.id = m.request_id
   where m.request_id = p_request
     and m.status = 'chosen'
     and (r.parent_id = auth.uid() or is_admin())
   order by m.created_at desc
   limit 1;

  if v_tutor is null then
    return null;  -- not owned, or no tutor chosen yet
  end if;

  select jsonb_build_object(
    'tutor_id',                v_tutor,
    'match_id',                v_match,
    'proposed_fee',            v_fee,
    'full_name',               p.full_name,
    'gender',                  tp.gender,
    'photo_path',              tp.photo_path,
    'bio',                     tp.bio,
    'education',               tp.education,
    'experience_years',        tp.experience_years,
    'teaches_online',          tp.teaches_online,
    'city',                    tp.city,
    'district',                tp.district,
    'preferred_location',      tp.preferred_location,
    'available_days',          tp.available_days,
    'available_slots',         tp.available_slots,
    'preferred_student_level', tp.preferred_student_level,
    'expected_fee',            tp.expected_fee,
    'languages',               tp.languages,
    'teaching_approach',       tp.teaching_approach,
    'strengths',               tp.strengths,
    'verification_status',     tp.verification_status,
    'rating_avg',              tp.rating_avg,
    'qualifications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'level', q.level, 'faculty', q.faculty, 'major', q.major,
        'institution', q.institution, 'graduation_year', q.graduation_year,
        'gpa', q.gpa, 'additional', q.additional) order by q.sort_order)
      from tutor_qualifications q where q.tutor_id = v_tutor), '[]'::jsonb),
    'experiences', coalesce((
      select jsonb_agg(jsonb_build_object(
        'institution', e.institution, 'role', e.role, 'classes', e.classes,
        'subjects', e.subjects, 'description', e.description,
        'achievements', e.achievements, 'methodology', e.methodology) order by e.sort_order)
      from tutor_experiences e where e.tutor_id = v_tutor), '[]'::jsonb),
    'subjects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'subject', s.name, 'level', l.name, 'monthly_fee', ts.monthly_fee))
      from tutor_subjects ts
      join subjects s on s.id = ts.subject_id
      join levels   l on l.id = ts.level_id
      where ts.tutor_id = v_tutor), '[]'::jsonb),
    'areas', coalesce((
      select jsonb_agg(a.name)
      from tutor_areas ta join areas a on a.id = ta.area_id
      where ta.tutor_id = v_tutor), '[]'::jsonb),
    'availability', coalesce((
      select jsonb_agg(jsonb_build_object('day_of_week', av.day_of_week, 'slot', av.slot)
             order by av.day_of_week)
      from tutor_availability av where av.tutor_id = v_tutor), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'doc_type', d.doc_type, 'file_name', d.file_name, 'review_status', d.review_status))
      from tutor_documents d where d.tutor_id = v_tutor), '[]'::jsonb)
  ) into v_result
  from profiles p
  join tutor_profiles tp on tp.user_id = p.id
  where p.id = v_tutor;

  return v_result;
end; $$;

grant execute on function assigned_tutor_profile(uuid) to anon, authenticated;

-- Re-establish PostgREST role grants for the new tables (RLS still gates rows).
grant all on notification_deliveries to anon, authenticated, service_role;
grant all on assignment_history      to anon, authenticated, service_role;
