import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  requestSchema,
  tutorSchema,
  fieldError,
  normalisePhone,
  toFieldErrors,
} from "@/lib/validation";
import { en, ne } from "@/lib/i18n/dictionaries";
import { commissionFor } from "@/lib/constants";

const err = (schema: Parameters<typeof fieldError>[0], name: string, v: unknown) =>
  fieldError(schema, name, v);

const validRequest = {
  contact_name: "Sita Gurung",
  phone: "9812345678",
  child_grade: "SEE (Class 9–10)",
  board: "NEB",
  subjects: ["Maths"],
  area: "Dharan",
  full_address: "",
  mode: "Home",
  budget: "8000",
  gender_pref: "Any",
  notes: "",
};

/* ── Phone (QA FT-03, FT-04, item 10) ─────────────────────────────── */
test("phone: normalises +977 / 977 / spaces / dashes", () => {
  assert.equal(normalisePhone("+977 98-1234 5678"), "9812345678");
  assert.equal(normalisePhone("977 9812345678"), "9812345678");
  assert.equal(normalisePhone("00977-9712345678"), "9712345678");
  assert.equal(normalisePhone(" 98123 45678 "), "9812345678");
});

test("phone: accepts 96/97/98, rejects other prefixes and bad input", () => {
  for (const ok of ["9612345678", "9712345678", "9812345678", "+977 9812345678"]) {
    assert.equal(err(requestSchema, "phone", ok), "", ok);
  }
  for (const bad of ["9012345678", "9512345678", "12345", "98abc12345", "981234567", "98123456789", ""]) {
    assert.equal(err(requestSchema, "phone", bad), "err.phone", bad);
  }
});

/* ── Names (QA FT-05, item 11) ────────────────────────────────────── */
test("name: letters (incl. Devanagari), dots, apostrophes, hyphens", () => {
  for (const ok of ["Sita Gurung", "सीता गुरुङ", "Ram B. K.C.", "D'Souza-Rai", "  Anita   Sharma "]) {
    assert.equal(err(requestSchema, "contact_name", ok), "", ok);
  }
});

test("name: rejects digits, symbols, blank and > 80 chars", () => {
  assert.equal(err(requestSchema, "contact_name", "12345"), "err.nameChars");
  assert.equal(err(requestSchema, "contact_name", "@@##"), "err.nameChars");
  assert.equal(err(requestSchema, "contact_name", "   "), "err.nameRequired");
  assert.equal(err(requestSchema, "contact_name", "A".repeat(150)), "err.nameTooLong");
  assert.equal(err(tutorSchema, "full_name", "12345"), "err.nameChars");
});

test("name: trimmed and inner spaces collapsed before saving", () => {
  const r = requestSchema.parse({ ...validRequest, contact_name: "  Sita    Gurung " });
  assert.equal(r.contact_name, "Sita Gurung");
});

/* ── Budget (QA FT-11, item 3) ────────────────────────────────────── */
test("budget: whole rupees 1,000–5,00,000; decimals rejected, not rounded", () => {
  assert.equal(err(requestSchema, "budget", "8000"), "");
  assert.equal(err(requestSchema, "budget", "8000.75"), "err.budgetWhole");
  assert.equal(err(requestSchema, "budget", "999"), "err.budgetMin");
  assert.equal(err(requestSchema, "budget", "0"), "err.budgetMin");
  assert.equal(err(requestSchema, "budget", "-500"), "err.budgetMin");
  assert.equal(err(requestSchema, "budget", "abc"), "err.budget");
  assert.equal(err(requestSchema, "budget", ""), "err.budget");
  assert.equal(err(requestSchema, "budget", "99999999"), "err.budgetMax");
  assert.equal(requestSchema.parse({ ...validRequest, budget: "8,000" }).budget, 8000);
});

/* ── Area, notes, enums (QA FT-14, FT-13, item 1, 13) ─────────────── */
test("area: required, free text outside the listed cities is fine", () => {
  assert.equal(err(requestSchema, "area", ""), "err.area");
  assert.equal(err(requestSchema, "area", " "), "err.area");
  assert.equal(err(requestSchema, "area", null), "err.area");
  assert.equal(err(requestSchema, "area", "Dharan"), "");
  assert.equal(requestSchema.parse(validRequest).area, "Dharan");
});

test("notes: up to 1000 chars; script text is kept as plain text", () => {
  assert.equal(err(requestSchema, "notes", "x".repeat(1000)), "");
  assert.equal(err(requestSchema, "notes", "x".repeat(1001)), "err.notesTooLong");
  const xss = `<script>alert(1)</script> <img src=x onerror=alert(2)>`;
  assert.equal(requestSchema.parse({ ...validRequest, notes: xss }).notes, xss);
});

test("server rejects a direct post with missing / forged fields (item 8)", () => {
  const r = requestSchema.safeParse({
    ...validRequest,
    contact_name: undefined,
    board: "Hogwarts",
    mode: "Teleport",
    subjects: ["Maths", "Alchemy"],
    child_grade: "Class 99",
  });
  assert.equal(r.success, false);
  const fe = toFieldErrors(r.error!);
  for (const f of ["contact_name", "board", "mode", "subjects", "child_grade"]) {
    assert.ok(fe[f]?.length, `expected an error for ${f}`);
  }
  assert.equal(requestSchema.safeParse(validRequest).success, true);
});

/* ── Become a tutor (BT-04, BT-07, item 12, 13) ───────────────────── */
test("tutor: gender required (no default), bio 20–1000", () => {
  assert.equal(err(tutorSchema, "gender", ""), "err.gender");
  assert.equal(err(tutorSchema, "gender", "Male"), "");
  assert.equal(err(tutorSchema, "bio", "too short"), "err.bioMin");
  assert.equal(err(tutorSchema, "bio", "x".repeat(1001)), "err.bioMax");
  assert.equal(err(tutorSchema, "bio", "I teach maths patiently every day."), "");
  assert.equal(err(tutorSchema, "experience_years", "2.5"), "");
  assert.equal(err(tutorSchema, "experience_years", ""), "");
  assert.equal(err(tutorSchema, "experience_years", "80"), "err.experience");
  assert.equal(err(tutorSchema, "experience_years", "abc"), "err.experience");
  assert.equal(err(tutorSchema, "agreement_accepted", null), "err.agreement");
});

/* ── Commission (item 15) ─────────────────────────────────────────── */
test("commission: 30% of first month + NPR 200", () => {
  assert.equal(commissionFor(8000), 2600);
  assert.equal(commissionFor(10000), 3200);
});

/* ── i18n: every error key the schema can return has English text ─── */
test("i18n: all err.* keys used in lib/validation.ts exist in the dictionary", () => {
  const src = readFileSync("lib/validation.ts", "utf8");
  const used = new Set(src.match(/"err\.[A-Za-z]+"/g)!.map((s) => s.slice(1, -1)));
  for (const key of used) assert.ok(key in en, `missing English text for ${key}`);
  for (const key of Object.keys(ne)) assert.ok(key in en, `Nepali key not in English: ${key}`);
});
