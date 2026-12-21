/**
 * The complete, parent-shareable tutor profile, as returned by the
 * `assigned_tutor_profile(request_id)` SECURITY DEFINER RPC (see
 * supabase/migrations/0003_assignments.sql).
 *
 * Everything here is either tutor-provided or admin-verified data pulled
 * from the authoritative tables at read time — never client-submitted, and
 * never a document URL. `documents` carries METADATA ONLY.
 *
 * These helpers are used by both the parent dashboard (render) and the
 * notification builders (email / WhatsApp), so the two always agree on what
 * a parent is shown.
 */

export type TutorQualification = {
  level: string | null;
  faculty: string | null;
  major: string | null;
  institution: string | null;
  graduation_year: number | null;
  gpa: string | null;
  additional: string | null;
};

export type TutorExperience = {
  institution: string | null;
  role: string | null;
  classes: string | null;
  subjects: string | null;
  description: string | null;
  achievements: string | null;
  methodology: string | null;
};

export type TutorSubjectRow = {
  subject: string;
  level: string;
  monthly_fee: number | null;
};

export type TutorAvailabilityRow = { day_of_week: number; slot: string };

export type TutorDocumentMeta = {
  doc_type: string;
  file_name: string | null;
  review_status: string; // pending | approved | rejected
};

export type AssignedTutorProfile = {
  tutor_id: string;
  match_id: string;
  proposed_fee: number | null;
  full_name: string;
  gender: string | null;
  photo_path: string | null;
  bio: string | null;
  education: string | null;
  experience_years: number | null;
  teaches_online: boolean | null;
  city: string | null;
  district: string | null;
  preferred_location: string | null;
  available_days: string | null;
  available_slots: string | null;
  preferred_student_level: string | null;
  expected_fee: number | null;
  languages: string | null;
  teaching_approach: string | null;
  strengths: string | null;
  verification_status: string | null;
  rating_avg: number | null;
  qualifications: TutorQualification[];
  experiences: TutorExperience[];
  subjects: TutorSubjectRow[];
  areas: string[];
  availability: TutorAvailabilityRow[];
  documents: TutorDocumentMeta[];
};

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Trim a value to a clean string, or null when there's nothing to show. */
function clean(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length ? s : null;
}

/** Distinct subject names the tutor teaches, newest info first. */
export function tutorSubjectsSummary(p: AssignedTutorProfile): string | null {
  const fromRows = p.subjects.map((s) => s.subject).filter(Boolean);
  const names = [...new Set(fromRows)];
  if (names.length) return names.join(", ");
  // Fall back to experience subjects if the matching table isn't populated.
  const exp = p.experiences.map((e) => clean(e.subjects)).filter(Boolean) as string[];
  return exp.length ? [...new Set(exp)].join("; ") : null;
}

/** Distinct class/level names the tutor teaches. */
export function tutorGradesSummary(p: AssignedTutorProfile): string | null {
  const levels = [...new Set(p.subjects.map((s) => s.level).filter(Boolean))];
  if (levels.length) return levels.join(", ");
  return clean(p.preferred_student_level);
}

/** The tutor's expected monthly fee (lowest subject fee, else expected_fee). */
export function tutorFee(p: AssignedTutorProfile): number | null {
  const fees = p.subjects
    .map((s) => (s.monthly_fee != null ? Number(s.monthly_fee) : null))
    .filter((n): n is number => n != null && Number.isFinite(n) && n > 0);
  if (fees.length) return Math.min(...fees);
  if (p.proposed_fee && p.proposed_fee > 0) return Number(p.proposed_fee);
  if (p.expected_fee && p.expected_fee > 0) return Number(p.expected_fee);
  return null;
}

/** Highest / primary qualification line, e.g. "M.Sc. Physics — Tribhuvan University". */
export function tutorTopQualification(p: AssignedTutorProfile): string | null {
  const q = p.qualifications[0];
  if (q) {
    const head = [clean(q.level), clean(q.major) ?? clean(q.faculty)].filter(Boolean).join(" ");
    const inst = clean(q.institution);
    const line = [head, inst].filter(Boolean).join(" — ");
    if (line) return line;
  }
  return clean(p.education);
}

export function tutorAreasSummary(p: AssignedTutorProfile): string | null {
  const areas = p.areas.filter(Boolean);
  if (areas.length) return [...new Set(areas)].join(", ");
  return clean(p.preferred_location) ?? clean(p.city);
}

export function tutorAvailabilitySummary(p: AssignedTutorProfile): string | null {
  if (p.availability.length) {
    const byDay = new Map<number, Set<string>>();
    for (const a of p.availability) {
      if (!byDay.has(a.day_of_week)) byDay.set(a.day_of_week, new Set());
      byDay.get(a.day_of_week)!.add(a.slot);
    }
    const parts = [...byDay.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([d, slots]) => `${DAY_NAMES[d] ?? `Day ${d}`} (${[...slots].join("/")})`);
    if (parts.length) return parts.join(", ");
  }
  const days = clean(p.available_days);
  const slots = clean(p.available_slots);
  return [days, slots].filter(Boolean).join(" · ") || null;
}

export function tutorModeSummary(p: AssignedTutorProfile): string {
  return p.teaches_online ? "Home & Online" : "Home (in person)";
}

/** Verification label, mapping the raw status to parent-facing wording. */
export function tutorVerificationLabel(p: AssignedTutorProfile): string {
  return p.verification_status === "approved"
    ? "Verified by Bright Path"
    : "Verification in progress";
}

/** Document rows worth showing a parent: name + type + whether verified.
 *  Never includes any path or URL. */
export function tutorDocumentSummary(
  p: AssignedTutorProfile
): { label: string; verified: boolean }[] {
  const LABELS: Record<string, string> = {
    cv: "CV / Resume",
    citizenship: "Citizenship / National ID",
    academic_certificate: "Academic certificate",
    certificate: "Academic certificate",
    training_certificate: "Training certificate",
    experience_letter: "Experience letter",
    police_report: "Police report",
    photo: "Photograph",
    other: "Supporting document",
  };
  return p.documents.map((d) => ({
    label: LABELS[d.doc_type] ?? d.doc_type,
    verified: d.review_status === "approved",
  }));
}

export { clean as cleanField, DAY_NAMES };
