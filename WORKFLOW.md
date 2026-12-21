# Bright Path — System Workflow

> Orientation doc for an agent/developer picking up this codebase. It explains
> **what the product does, who the actors are, and how a request/tutor moves
> through the system end to end** — plus where each step lives in code.

**Bright Path** is a home-tuition matching platform for Nepal. Parents
post what their child needs; a human admin verifies tutors and hand-matches
them; Bright Path earns a one-time commission (default 50% of the first month's fee)
when a tuition is confirmed.

Stack: **Next.js App Router** (Server Actions + Route Handlers) + **Supabase**
(Postgres, Auth/GoTrue, Storage, RLS). Email via **Resend**. Payments via
**eSewa** and **Khalti**. Everything security-sensitive is enforced in Postgres
(RLS + SECURITY DEFINER functions), not just in the UI.

---

## 1. Actors & roles

| Role | How they get it | Area | Guard |
| --- | --- | --- | --- |
| **Guest** (anon) | no login | `app/(public)/` | — |
| **Parent** | sign-up, or implicit via guest request | `app/parent/` | middleware + RLS |
| **Tutor** | provisioned by admin **on approval** | `app/tutor/` | middleware + RLS + approval gate |
| **Admin** | set by hand in DB (`role='admin'`) | `app/admin/` | middleware + RLS |

Role lives in two places and they must agree:
- **`profiles.role`** (Postgres) — the source of truth for RLS via `is_admin()` / `auth_role()` (both `SECURITY DEFINER`, read the `profiles` row for `auth.uid()`).
- **`app_metadata.role`** in the JWT — read cheaply by [middleware.ts](middleware.ts) for the coarse "which door" gate. Set in `app_metadata` (server-only, unspoofable), with a copy in `user_metadata` for the `handle_new_user` trigger.

`handle_new_user` trigger (on `auth.users` insert) auto-creates the `profiles`
row and, for tutors, a `pending_review` `tutor_applications` row.

---

## 2. Two entry points (both public, no login required)

### A. Parent posts a request — "Find a tutor"
`app/(public)/find-tutor/` → `RequestForm.tsx` (multi-step, validated) → `actions.ts::submitRequest`.

1. Zod-validates the form; rate-limited by IP (`lib/rate-limit.ts`, 10 / 10 min).
2. Calls **one** RPC `submit_tuition_request(...)` (`SECURITY DEFINER`), which:
   - resolves the free-text area to an `areas.id` (fuzzy `ilike`),
   - inserts `requests` (`status='new'`, `parent_id = auth.uid()` — **null for a guest**),
   - inserts `request_subjects`, optional `case_notes`,
   - runs `match_tutors(request_id)` and returns `{request_id, matches[]}`.
3. The parent immediately sees a **ranked, contact-free** tutor list. A DB
   failure never blocks them — the UI falls back to "message us on WhatsApp".

`match_tutors` (parent-facing) filters **hard** on subject, level (from
`child_grade`), area-or-online, gender preference, and budget; ranks by
`matched_subjects desc, rating desc, fee asc`; returns **no contact details**.

### B. Tutor applies — "Become a tutor"
`app/(public)/become-tutor/` → `TutorForm.tsx` (multi-step + agreement) → `actions.ts::submitApplication`.

**Key design point: the applicant has NO auth account yet.** A guest fills the
form and uploads documents; the auth user is only created when an admin
approves. So the pre-account world uses a separate table pair:

- **`tutor_applicants`** — the application (name, email, phone, education, bio, areas, levels, status).
- **`applicant_documents`** — files stored in the **private** `tutor-documents` bucket under `applicants/<applicant_id>/…`, written with the **service-role key** (the visitor has no session, and RLS exposes these tables to admins only).

Flow:
1. Zod-validate; rate-limit (5 / 10 min). **Agreement acceptance is mandatory**
   and the version/timestamp are pinned server-side (client value not trusted).
2. CV is required; each file is server-validated (`lib/uploads.ts`: type, ext, size).
3. **Resubmission:** if an open application exists for that email —
   - `under_review`/`pending_review` → rejected ("already under review"),
   - `changes_requested` → updated in place, old docs deleted, status reset to `pending_review`.
4. Best-effort "application received" email (capped at 8s, audited in `email_notifications`).

> There is also a logged-in document flow for already-provisioned tutors:
> `app/tutor/documents/actions.ts` (`uploadDocument` / `deleteDocument` /
> `submitForReview`). Same private bucket, but under `<user_id>/…` and gated by
> RLS to the owner. `submitForReview` refuses without a CV.

---

## 3. Admin review → tutor provisioning

`app/admin/applicants/` (list + `[id]` detail) → `actions.ts`. Every action
calls `requireAdmin()` and runs with the **service-role** client.

- **`requestChanges(feedback)`** → applicant `changes_requested` + emails feedback. Tutor can resubmit (path B.3).
- **`rejectApplicant(reason)`** → applicant `rejected` + email.
- **`approveApplicant`** — the big one, in order:
  1. `auth.admin.createUser` (email pre-confirmed; `app_metadata.role='tutor'`), or reuse an existing user for that email.
  2. Upsert `profiles` + an **`approved`** `tutor_profiles` row (`verified_by`, `verified_at`).
  3. **Move** each doc `applicants/<id>/…` → `<uid>/…` and insert `tutor_documents`.
  4. Replace the trigger-made application with an `approved` one, **keeping the original application number**.
  5. Mark `tutor_applicants.status='approved'`, set `provisioned_user_id=uid`.
  6. Generate a **recovery/set-password link** and email it → tutor sets their password and logs in.

### Application status is mirrored by triggers
`tutor_applications` has its own lifecycle (`pending_review → under_review →
changes_requested → approved/rejected`). Triggers keep things consistent and safe:
- `guard_application_status` (BEFORE UPDATE): a non-admin can only do `changes_requested → pending_review`; any other self-transition is reverted.
- `on_application_change` (AFTER): appends to `application_status_history` **and mirrors** onto `tutor_profiles.verification_status` (approved/needs_info/rejected/pending) so the matching engine stays correct.
- `guard_verification` (BEFORE UPDATE on `tutor_profiles`): a tutor can never change their own verification fields.

### The approval gate (middleware)
In [middleware.ts](middleware.ts): a logged-in tutor whose
`tutor_profiles.verification_status != 'approved'` is redirected to
`/tutor/application-status` and can only reach that page and `/tutor/documents`.
Only an approved tutor reaches the real dashboard.

---

## 4. The case lifecycle (admin matchmaking)

A `requests` row is a "case". `case_status` enum:
`new → verified → tutors_shared → demo_scheduled → demo_done → confirmed → active → replacement → closed`.

Admin works a case in `app/admin/requests/[id]/` → `actions.ts`:
- **`updateCaseStatus`** — move the case along the enum.
- **`addCaseNote`** — call log / internal notes (`case_notes`, admin-only).
- **`shareTutors`** — insert `matches` (`status='shared'`) for the ticked tutors and advance the case to `tutors_shared`.

Admin picks candidates with **`match_tutors_admin(request_id)`** — broader than
the parent version: it filters on area/subject/level but **does NOT drop tutors
over budget or gender pref**; it returns those fields so the admin can weigh
them while hand-picking (limit 50 vs. 20).

`matches` has its own status: `shared → accepted/declined → demo_scheduled →
demo_done → chosen/not_chosen`. When a match reaches **`chosen`**, that's when
contact details (phone, full address) are meant to be exchanged.

---

## 5. Tuition & money

- **`tuitions`** — created from a `chosen` match: `monthly_fee`, `commission_rate` (default 0.5), `status active/ended`.
- **`payments`** — `direction in|payout`, `method esewa|khalti|fonepay|bank|cash`, `status pending|paid|failed|refunded`, unique `gateway_ref`.
- **`attendance`**, **`reviews`** (1–5, triggers `sync_tutor_rating` to update `tutor_profiles.rating_avg`).

### Online payment loop (eSewa / Khalti) — never trust the browser
1. **Initiate** — `POST app/api/payments/initiate/route.ts`: must be the owning
   parent (checked via RLS join `tuition → match → request.parent_id`). **Amount
   is derived server-side** (`monthly_fee * commission_rate`), never from the
   client. Inserts a `pending` payment with a fresh `gateway_ref = uuid`, then
   returns the eSewa form payload or a Khalti redirect URL. (`lib/payments/*`.)
2. **Callback** — e.g. `app/api/payments/esewa/callback/route.ts`: decodes the
   gateway's reference, loads the `pending` payment, **re-verifies with the
   gateway server-side** (`verifyEsewa`), and only then flips it to `paid`
   (guarded against concurrent callbacks with `.eq('status','pending')`).
   Browser redirect params alone never mark anything paid.

---

## 6. Security model (read before touching data access)

- **RLS is ON for every table.** Policies live in `supabase/migrations/0001_init.sql` §5. Most follow "owner (`= auth.uid()`) or `is_admin()`"; parent/tutor reads of matches/tuitions/payments go through joins back to `requests.parent_id` / `matches.tutor_id`.
- **Privacy:** `requests.phone` and `full_address` are private; public tutor data is served through the **`public_tutors`** view (no contact details). Contact is exchanged only once a match is `chosen`.
- **Documents:** private `tutor-documents` bucket; storage policies scope each object to `foldername[1] = auth.uid()` (owner) or `is_admin()`. Admins view via short-lived signed URLs. `avatars` bucket is public.
- **Service-role key is server-only** — used for the two paths with no user session: public applicant submission (path B) and approval-time provisioning (§3). It bypasses RLS, so those tables (`tutor_applicants`, `applicant_documents`) expose **no** public policy.
- **`SECURITY DEFINER` RPCs** (`match_tutors`, `match_tutors_admin`,
  `submit_tuition_request`, `is_admin`, `auth_role`) let anon/guests get results
  without being able to read raw tables; `set search_path = public` on each.

---

## 7. Where things live

```
middleware.ts                 session refresh + role gate + tutor approval gate
app/(public)/
  find-tutor/                 parent request form  → submit_tuition_request RPC
  become-tutor/               public tutor application (no account) + agreement
  application-status/         guest lookup of an application by number
app/(auth)/                   login, forgot/reset password
app/tutor/                    approved-tutor dashboard, documents, profile, earnings
app/parent/                   parent dashboard, requests, profile
app/admin/
  applicants/                 review queue → approve/reject/request-changes (+provision)
  requests/[id]/              case detail: status, notes, shareTutors (match_tutors_admin)
  tutors/  payments/          verified tutors, payments admin
app/api/payments/             initiate + esewa/khalti callbacks (verify server-side)
app/auth/signout/             POST sign-out
lib/supabase/                 client.ts (browser), server.ts (server + service-role)
lib/payments/                 esewa.ts, khalti.ts
lib/                          constants, lookups, email (Resend), uploads, rate-limit, utils
supabase/migrations/          0001_init.sql (schema+RLS+storage+functions+seed), 0002_applicant_agreement.sql
```

### Seed logins (from `supabase db reset`)
- `admin@gmail.com` / `admin123` — admin
- `anita@gmail.com` (+ rajesh/sita/bikash/pooja) / `tutor123` — approved tutors (appear in matches)
- `parent@gmail.com` / `parent123` — parent

---

## 8. The one-paragraph version

A parent fills a public form; a `SECURITY DEFINER` RPC saves the case and hands
back a ranked, contact-free list of **approved** tutors. Tutors enter through a
separate public application (no account yet) that lands in `tutor_applicants`
with documents in a private bucket; an admin approves it, which **provisions**
the Supabase auth user, copies documents into the tutor's folder, flips the
profile to `approved`, and emails a set-password link — triggers mirror the
application status onto `tutor_profiles.verification_status` so the tutor then
shows up in matches and clears the middleware approval gate. The admin works
each case through a status enum, hand-picks tutors with `match_tutors_admin`,
and `shareTutors` creates `matches`. A chosen match becomes a `tuition`; the
first-month commission is paid online, with the **amount derived server-side**
and the gateway **re-verified** before anything is marked `paid`. RLS in
Postgres — not the UI — enforces every row of this.
```
