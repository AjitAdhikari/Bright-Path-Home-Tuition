/**
 * Shared validation rules for the two public forms. Imported by the client
 * components (live, per-field checks) AND the server actions (authoritative
 * check), so the two can never drift apart.
 *
 * Messages are i18n keys (see lib/i18n/dictionaries.ts), not sentences: the
 * server returns the key in fieldErrors and the client renders it with t().
 */
import { z } from "zod";
import { BOARDS, MODES, GENDER_PREF, LEVELS, SUBJECTS } from "@/lib/constants";

/* ── Limits ──────────────────────────────────────────────────────── */
export const LIMITS = {
  nameMin: 2,
  nameMax: 80,
  areaMin: 2,
  areaMax: 120,
  addressMax: 300,
  notesMax: 1000,
  bioMin: 20,
  bioMax: 1000,
  budgetMin: 1000,
  budgetMax: 500_000,
  /** Long enough for a pasted "+977 98XX XXX XXX" before it is normalised. */
  phoneInputMax: 20,
} as const;

/* ── Phone ───────────────────────────────────────────────────────── */
/** Nepali mobile: 10 digits starting 96, 97 or 98. */
export const NEPALI_MOBILE_RE = /^9[678]\d{8}$/;

/**
 * Normalise what a person typed or pasted into a bare 10-digit number:
 * drops spaces, dashes, dots and brackets, and a leading +977 / 00977 / 977.
 * Anything else is returned as-is (minus separators) so validation can reject it.
 */
export function normalisePhone(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let v = raw.replace(/[\s\-().]/g, "");
  if (v.startsWith("+977")) v = v.slice(4);
  else if (v.startsWith("00977")) v = v.slice(5);
  else if (v.startsWith("977") && v.length === 13) v = v.slice(3);
  return v;
}

/* ── Names ───────────────────────────────────────────────────────── */
/**
 * Letters in any script (incl. Devanagari and its vowel signs, which are
 * Unicode "marks"), plus spaces, dots, apostrophes and hyphens. Must start
 * with a letter, so "12345", "@@##" and ". -" are all rejected.
 */
export const NAME_RE = /^\p{L}[\p{L}\p{M} .'’\-]*$/u;

const trim = (v: unknown) => (typeof v === "string" ? v.trim() : v);
/** Collapse runs of whitespace so "Sita    Gurung" is stored cleanly. */
const squash = (v: unknown) =>
  typeof v === "string" ? v.trim().replace(/\s+/g, " ") : v;
/** FormData gives null for a missing field; treat it as an empty string. */
const str = (v: unknown) => (v == null ? "" : v);

export const nameField = z.preprocess(
  (v) => squash(str(v)),
  z
    .string()
    .min(LIMITS.nameMin, "err.nameRequired")
    .max(LIMITS.nameMax, "err.nameTooLong")
    .regex(NAME_RE, "err.nameChars")
);

export const phoneField = z.preprocess(
  (v) => normalisePhone(str(v)),
  z.string().regex(NEPALI_MOBILE_RE, "err.phone")
);

/* ── Find a tutor ────────────────────────────────────────────────── */
export const requestSchema = z.object({
  contact_name: nameField,
  phone: phoneField,
  child_grade: z.enum(LEVELS, { message: "err.level" }),
  board: z.enum(BOARDS, { message: "err.board" }),
  subjects: z
    .array(z.enum(SUBJECTS, { message: "err.subjects" }))
    .min(1, "err.subjects"),
  area: z.preprocess(
    (v) => squash(str(v)),
    z
      .string()
      .min(LIMITS.areaMin, "err.area")
      .max(LIMITS.areaMax, "err.areaTooLong")
  ),
  full_address: z.preprocess(
    (v) => trim(str(v)),
    z.string().max(LIMITS.addressMax, "err.addressTooLong")
  ),
  mode: z.enum(MODES, { message: "err.mode" }),
  // Whole rupees only. A decimal is rejected, never silently rounded.
  budget: z.preprocess(
    (v) => {
      const s = typeof v === "string" ? v.trim().replace(/,/g, "") : v;
      if (s === "" || s == null) return undefined;
      if (typeof s === "string") return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
      return s;
    },
    z
      .number({ message: "err.budget" })
      .int("err.budgetWhole")
      .min(LIMITS.budgetMin, "err.budgetMin")
      .max(LIMITS.budgetMax, "err.budgetMax")
  ),
  gender_pref: z.enum(GENDER_PREF, { message: "err.genderPref" }),
  notes: z.preprocess(
    (v) => trim(str(v)),
    z.string().max(LIMITS.notesMax, "err.notesTooLong")
  ),
});
export type RequestInput = z.infer<typeof requestSchema>;

/* ── Become a tutor ──────────────────────────────────────────────── */
export const TUTOR_GENDERS = ["Male", "Female", "Other"] as const;

export const tutorSchema = z.object({
  full_name: nameField,
  phone: phoneField,
  email: z.preprocess(
    (v) => trim(str(v)),
    z.string().max(254, "err.email").email("err.email")
  ),
  education: z.preprocess(
    (v) => trim(str(v)),
    z.string().min(2, "err.education").max(200, "err.education")
  ),
  // Optional: empty means 0. Half years (2.5) are allowed.
  experience_years: z.preprocess(
    (v) => (v === "" || v == null ? 0 : Number(v)),
    z.number({ message: "err.experience" }).min(0, "err.experience").max(50, "err.experience")
  ),
  gender: z.enum(TUTOR_GENDERS, { message: "err.gender" }),
  levels: z
    .array(z.enum(LEVELS, { message: "err.levels" }))
    .min(1, "err.levels"),
  areas: z.preprocess(
    (v) => squash(str(v)),
    z.string().min(2, "err.areas").max(300, "err.areas")
  ),
  bio: z.preprocess(
    (v) => trim(str(v)),
    z.string().min(LIMITS.bioMin, "err.bioMin").max(LIMITS.bioMax, "err.bioMax")
  ),
  // The checkbox submits "yes" only when ticked; anything else is rejected.
  agreement_accepted: z.preprocess(
    (v) => v === "yes" || v === "true" || v === "on" || v === true,
    z.literal(true, { message: "err.agreement" })
  ),
});
export type TutorInput = z.infer<typeof tutorSchema>;

/* ── Helpers ─────────────────────────────────────────────────────── */
type AnyObject = { shape: Record<string, z.ZodType> };

/** Validate one field of a schema; returns its first error key, or "". */
export function fieldError(schema: AnyObject, name: string, value: unknown): string {
  const field = schema.shape[name];
  if (!field) return "";
  const r = field.safeParse(value);
  return r.success ? "" : (r.error.issues[0]?.message ?? "err.generic");
}

/** zod error → { field: [messageKey] } for the forms' error routing. */
export function toFieldErrors(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

/* ── Uploads (client-side pre-check; server re-checks + sniffs bytes) ─ */
export function extOf(name: string) {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}
