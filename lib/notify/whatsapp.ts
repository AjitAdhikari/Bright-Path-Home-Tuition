import "server-only";
import { SITE } from "@/lib/constants";
import {
  type AssignedTutorProfile,
  tutorTopQualification,
  tutorSubjectsSummary,
  tutorGradesSummary,
  tutorAreasSummary,
  tutorAvailabilitySummary,
  tutorModeSummary,
  tutorFee,
  tutorVerificationLabel,
} from "@/lib/notify/tutor-profile";
import { npr } from "@/lib/utils";

/**
 * WhatsApp notification provider.
 *
 * STATUS: manual-only. No official WhatsApp Business API provider is wired
 * yet, so `sendWhatsapp` never pretends to deliver — it returns
 * `not_configured`, and the admin UI falls back to a prefilled wa.me link the
 * admin sends by hand. The provider interface below is the single seam to
 * wire a real provider later (Meta WhatsApp Cloud API shown in comments);
 * once implemented, the assignment flow needs no other change.
 */

export type WhatsappResult = {
  status: "sent" | "failed" | "not_configured";
  providerId?: string;
  error?: string;
};

/** True only when every credential a real provider needs is present. */
export function isWhatsappConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_API_URL &&
      process.env.WHATSAPP_API_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID
  );
}

/**
 * Send a WhatsApp message to a parent.
 *
 * Deliberately a no-op stub for now: it returns `not_configured` unless/until
 * a provider is wired, so delivery is NEVER faked. To make it live, implement
 * the block below against the Meta WhatsApp Cloud API (or another official
 * provider) and ensure an approved message template is used where required:
 *
 *   const res = await fetch(
 *     `${process.env.WHATSAPP_API_URL}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
 *     {
 *       method: "POST",
 *       headers: {
 *         Authorization: `Bearer ${process.env.WHATSAPP_API_TOKEN}`,
 *         "Content-Type": "application/json",
 *       },
 *       body: JSON.stringify({
 *         messaging_product: "whatsapp",
 *         to: normalizePhone(toPhone),
 *         type: "template",              // template required for business-initiated msgs
 *         template: { name: "tutor_assigned", language: { code: "en" }, components: [...] },
 *       }),
 *     }
 *   );
 *   // parse res → { status: "sent", providerId: <wamid> } | { status: "failed", error }
 */
export async function sendWhatsapp(
  _toPhone: string,
  _body: string
): Promise<WhatsappResult> {
  if (!isWhatsappConfigured()) {
    return { status: "not_configured" };
  }
  // Provider credentials exist but no implementation is shipped yet. Report
  // not_configured rather than silently dropping or faking a send.
  return {
    status: "not_configured",
    error: "WhatsApp provider credentials present but sender is not implemented.",
  };
}

/** Normalise a Nepali mobile number to the wa.me / E.164 shape (977XXXXXXXXXX). */
export function normalizePhone(raw: string): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("977")) return digits;
  if (digits.length === 10) return `977${digits}`;
  return digits;
}

/** A prefilled wa.me link the admin can click to send the message by hand. */
export function manualWhatsappLink(phone: string, text: string): string {
  return `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(text)}`;
}

/**
 * The concise, parent-facing WhatsApp message for an assignment. Populates
 * only the fields that exist; missing optional data is omitted (never shown
 * as blank or placeholder). Contains NO document URLs.
 */
export function buildAssignmentWhatsapp(opts: {
  parentName: string;
  profile: AssignedTutorProfile;
  requirement: { ref: string; grade: string; subjects: string; mode: string };
  dashboardUrl: string;
  replacement?: boolean;
}): string {
  const { parentName, profile: p, requirement, dashboardUrl, replacement } = opts;
  const fee = tutorFee(p);
  const lines: string[] = [];

  lines.push(`Hello ${parentName || "Parent"},`);
  lines.push("");
  lines.push(
    replacement
      ? `Update: ${SITE.fullName} has assigned a new tutor for your tuition requirement (#${requirement.ref}).`
      : `Good news! ${SITE.fullName} has assigned a tutor for your tuition requirement (#${requirement.ref}).`
  );
  lines.push("");
  lines.push("*Assigned Tutor Details*");

  const add = (label: string, value: string | null | undefined) => {
    if (value && String(value).trim()) lines.push(`${label}: ${value}`);
  };
  add("Name", p.full_name);
  add("Qualification", tutorTopQualification(p));
  add(
    "Experience",
    p.experience_years != null && p.experience_years > 0
      ? `${p.experience_years} yr${p.experience_years === 1 ? "" : "s"}`
      : null
  );
  add("Subjects", tutorSubjectsSummary(p));
  add("Classes", tutorGradesSummary(p));
  add("Teaching area", tutorAreasSummary(p));
  add("Mode", tutorModeSummary(p));
  add("Availability", tutorAvailabilitySummary(p));
  add("Expected fee", fee != null ? `${npr(fee)}/month` : null);
  add("Verification", tutorVerificationLabel(p));

  lines.push("");
  lines.push(
    "Your tutor's complete profile — qualifications, experience and verified document list — is in your parent dashboard:"
  );
  lines.push(dashboardUrl);
  lines.push("");
  lines.push(`Questions? Reply here or contact ${SITE.fullName}.`);
  lines.push("");
  lines.push(`Thank you,\n${SITE.fullName}`);

  return lines.join("\n");
}
