import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { SITE } from "@/lib/constants";
import { createAdminClient } from "@/lib/supabase/server";
import { npr } from "@/lib/utils";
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
  tutorDocumentSummary,
  cleanField,
} from "@/lib/notify/tutor-profile";

/**
 * Transactional email over SMTP (via nodemailer). Every send is logged to
 * `email_notifications` for admin audit.
 *
 * Email is OPTIONAL infrastructure: if SMTP is not configured the call is a
 * graceful no-op (status "skipped"), so the application workflow never blocks
 * on mail delivery. Set these environment variables to make delivery live:
 *
 *   SMTP_HOST      e.g. smtp.gmail.com, smtp.zoho.com, mail.yourdomain.com
 *   SMTP_PORT      587 (STARTTLS, default) or 465 (implicit TLS)
 *   SMTP_SECURE    "true" for port 465, otherwise leave unset/"false"
 *   SMTP_USER      the SMTP login (usually the full email address)
 *   SMTP_PASS      the SMTP password / app password
 *   EMAIL_FROM     the From header, e.g. Bright Path <noreply@yourdomain.com>
 *
 * The transporter is created once per server process and reused.
 */

let cachedTransporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (cachedTransporter !== undefined) return cachedTransporter;

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  // All three are required for a usable connection; otherwise email is disabled.
  if (!host || !user || !pass) {
    cachedTransporter = null;
    return null;
  }

  const port = Number(process.env.SMTP_PORT ?? 587);
  // Port 465 uses implicit TLS; 587/25 use STARTTLS (secure:false + upgrade).
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : port === 465;

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    // Fail fast instead of hanging the request (and the submit button) when the
    // SMTP host is slow or unreachable from the server. Email is best-effort;
    // a failed send is logged and never blocks the application workflow.
    connectionTimeout: 10_000, // waiting for the TCP connection
    greetingTimeout: 10_000, // waiting for the SMTP greeting
    socketTimeout: 20_000, // inactivity on an established connection
  });
  return cachedTransporter;
}

export type EmailTemplate =
  | "application_received"
  | "application_approved"
  | "application_changes_requested"
  | "application_rejected"
  | "tutor_assigned"
  | "tutor_replaced";

type SendArgs = {
  to: string;
  subject: string;
  html: string;
  template: EmailTemplate;
  /** Links the audit record to a tutor application when known. */
  applicationId?: string | null;
};

type SendResult = {
  status: "sent" | "failed" | "skipped";
  providerId?: string;
  error?: string;
};

export async function sendEmail({
  to,
  subject,
  html,
  template,
  applicationId = null,
}: SendArgs): Promise<SendResult> {
  const from =
    process.env.EMAIL_FROM ??
    process.env.SMTP_USER ??
    `${SITE.name} <no-reply@localhost>`;
  const transporter = getTransporter();

  let result: SendResult;

  if (!transporter) {
    result = { status: "skipped", error: "SMTP not configured" };
  } else {
    try {
      const info = await transporter.sendMail({ from, to, subject, html });
      // SMTP accepted the message for at least one recipient.
      const accepted = (info.accepted ?? []) as Array<string | { address: string }>;
      if (accepted.length === 0) {
        result = {
          status: "failed",
          error: `No recipient accepted: ${info.response ?? ""}`.slice(0, 500),
        };
      } else {
        result = { status: "sent", providerId: info.messageId };
      }
    } catch (e) {
      result = {
        status: "failed",
        error: e instanceof Error ? e.message.slice(0, 500) : "send failed",
      };
    }
  }

  // Best-effort audit log — never let logging failure surface to the caller.
  try {
    const admin = createAdminClient();
    await admin.from("email_notifications").insert({
      application_id: applicationId,
      to_email: to,
      template,
      subject,
      status: result.status,
      provider_id: result.providerId ?? null,
      error: result.error ?? null,
      sent_at: result.status === "sent" ? new Date().toISOString() : null,
    });
  } catch {
    // swallow — the email outcome is what matters to the workflow
  }

  return result;
}

/* ── Templates ─────────────────────────────────────────────────────────── */

const SIG = `<p style="margin:24px 0 0;color:#5a6676">Best regards,<br/><strong>${SITE.name} Team</strong></p>`;

function shell(body: string) {
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#19222f;line-height:1.6">
    <h2 style="color:#17284d;margin:0 0 16px">${SITE.name}</h2>
    ${body}
    ${SIG}
  </div>`;
}

export function applicationReceivedEmail(name: string) {
  return {
    subject: "Your Tutor Application Has Been Received",
    html: shell(`
      <p>Dear ${escapeHtml(name)},</p>
      <p>Thank you for applying to become a tutor at ${SITE.fullName}.</p>
      <p>We have successfully received your application and documents. Your
      application is currently <strong>pending review</strong> by our admin team.</p>
      <p>Once your application is approved, you will receive another email with
      instructions on how to access your Teacher Dashboard.</p>
      <p>Thank you for your interest in joining ${SITE.name}.</p>
    `),
  };
}

export function applicationApprovedEmail(name: string, setPasswordUrl: string) {
  return {
    subject: "Congratulations! Your Tutor Application Has Been Approved",
    html: shell(`
      <p>Dear ${escapeHtml(name)},</p>
      <p><strong>Congratulations!</strong></p>
      <p>We are pleased to inform you that your application to become a tutor at
      ${SITE.fullName} has been reviewed and <strong>approved</strong> by our admin team.</p>
      <p>Your Teacher account is now ready. Set your password using the secure
      link below, then sign in to access your Teacher Dashboard:</p>
      <p><a href="${setPasswordUrl}" style="display:inline-block;background:#17284d;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none">Set your password &amp; sign in</a></p>
      <p style="color:#5a6676;font-size:13px">This link expires for your security. If it has expired, use “Forgot password” on the login page with this email.</p>
      <p>We look forward to working with you!</p>
    `),
  };
}

export function applicationChangesRequestedEmail(
  name: string,
  feedback: string,
  statusUrl: string
) {
  return {
    subject: "Action Needed on Your Tutor Application",
    html: shell(`
      <p>Dear ${escapeHtml(name)},</p>
      <p>Our admin team has reviewed your application and needs a few changes
      before it can be approved:</p>
      <blockquote style="border-left:3px solid #e0a23b;margin:16px 0;padding:8px 16px;color:#45505f;background:#fdf6e8">${escapeHtml(feedback)}</blockquote>
      <p>Please update the requested information and resubmit your application:</p>
      <p><a href="${statusUrl}" style="display:inline-block;background:#17284d;color:#fff;padding:10px 20px;border-radius:8px;text-decoration:none">Update My Application</a></p>
    `),
  };
}

export function applicationRejectedEmail(name: string, reason?: string) {
  return {
    subject: "Update on Your Tutor Application",
    html: shell(`
      <p>Dear ${escapeHtml(name)},</p>
      <p>Thank you for your interest in joining ${SITE.fullName}. After careful
      review, we are unable to approve your application at this time.</p>
      ${reason ? `<blockquote style="border-left:3px solid #b4322b;margin:16px 0;padding:8px 16px;color:#45505f;background:#fbf3f2">${escapeHtml(reason)}</blockquote>` : ""}
      <p>You are welcome to apply again in the future.</p>
    `),
  };
}

/**
 * The complete, professional "your tutor has been assigned" email. Renders a
 * clean profile-card layout from authoritative DB data. Missing optional
 * fields are omitted (no blanks or placeholders). Document rows show the
 * NAME + verification only — never a link to a private file. The CTA points at
 * the authenticated parent dashboard, not a public URL.
 */
export function tutorAssignedEmail(opts: {
  parentName: string;
  profile: AssignedTutorProfile;
  requirement: {
    ref: string;
    grade: string | null;
    subjects: string | null;
    area: string | null;
    mode: string | null;
  };
  dashboardUrl: string;
  replacement?: boolean;
}) {
  const { parentName, profile: p, requirement, dashboardUrl, replacement } = opts;
  const e = escapeHtml;

  const row = (label: string, value: string | null | undefined) =>
    value && String(value).trim()
      ? `<tr>
          <td style="padding:6px 12px 6px 0;color:#5a6676;vertical-align:top;white-space:nowrap">${e(label)}</td>
          <td style="padding:6px 0;color:#19222f;font-weight:600">${e(String(value))}</td>
        </tr>`
      : "";

  const fee = tutorFee(p);
  const experience =
    p.experience_years != null && p.experience_years > 0
      ? `${p.experience_years} year${p.experience_years === 1 ? "" : "s"}`
      : null;

  const profileRows = [
    row("Name", p.full_name),
    row("Qualification", tutorTopQualification(p)),
    row("Experience", experience),
    row("Subjects", tutorSubjectsSummary(p)),
    row("Classes / levels", tutorGradesSummary(p)),
    row("Teaching area", tutorAreasSummary(p)),
    row("Mode", tutorModeSummary(p)),
    row("Availability", tutorAvailabilitySummary(p)),
    row("Expected monthly fee", fee != null ? npr(fee) : null),
    row("Languages", cleanField(p.languages)),
  ]
    .filter(Boolean)
    .join("");

  const verified = p.verification_status === "approved";
  const verifyBadge = `<span style="display:inline-block;padding:3px 10px;border-radius:6px;font-size:12px;font-weight:700;${
    verified ? "background:#e7f6ee;color:#1a7f46" : "background:#fdf6e8;color:#9a6b12"
  }">${e(tutorVerificationLabel(p))}</span>`;

  const extraQuals = p.qualifications
    .slice(1)
    .map((q) =>
      [cleanField(q.level), cleanField(q.major) ?? cleanField(q.faculty), cleanField(q.institution)]
        .filter(Boolean)
        .join(" — ")
    )
    .filter(Boolean);
  const qualsBlock = extraQuals.length
    ? `<p style="margin:16px 0 4px;font-weight:700;color:#17284d">Other qualifications</p>
       <ul style="margin:0;padding-left:18px;color:#45505f">${extraQuals
         .map((q) => `<li>${e(q)}</li>`)
         .join("")}</ul>`
    : "";

  const expBlock = p.experiences.length
    ? `<p style="margin:16px 0 4px;font-weight:700;color:#17284d">Teaching experience</p>
       <ul style="margin:0;padding-left:18px;color:#45505f">${p.experiences
         .map((x) => {
           const head = [cleanField(x.role), cleanField(x.institution)].filter(Boolean).join(" @ ");
           const detail = [cleanField(x.subjects), cleanField(x.classes)].filter(Boolean).join(" · ");
           return `<li>${e([head, detail].filter(Boolean).join(" — ")) || "Experience on file"}</li>`;
         })
         .join("")}</ul>`
    : "";

  const docs = tutorDocumentSummary(p);
  const docsBlock = docs.length
    ? `<p style="margin:16px 0 4px;font-weight:700;color:#17284d">Documents on file</p>
       <ul style="margin:0;padding-left:18px;color:#45505f">${docs
         .map(
           (d) =>
             `<li>${e(d.label)} ${
               d.verified
                 ? '<span style="color:#1a7f46;font-weight:600">(verified)</span>'
                 : '<span style="color:#9a6b12">(submitted)</span>'
             }</li>`
         )
         .join("")}</ul>
       <p style="margin:6px 0 0;font-size:12px;color:#8a94a3">For privacy, documents are reviewed by our team and are not attached to this email.</p>`
    : "";

  const bio = cleanField(p.teaching_approach) ?? cleanField(p.bio);
  const bioBlock = bio
    ? `<p style="margin:16px 0 4px;font-weight:700;color:#17284d">About the tutor</p>
       <p style="margin:0;color:#45505f">${e(bio)}</p>`
    : "";

  const reqRows = [
    row("Requirement no.", `#${requirement.ref}`),
    row("Student grade", requirement.grade),
    row("Subjects", requirement.subjects),
    row("Teaching area", requirement.area),
    row("Mode", requirement.mode ? requirement.mode[0].toUpperCase() + requirement.mode.slice(1) : null),
  ]
    .filter(Boolean)
    .join("");

  return {
    subject: replacement
      ? "Your Home Tutor Has Been Updated – Bright Path Home Tuition"
      : "Your Home Tutor Has Been Assigned – Bright Path Home Tuition",
    html: shell(`
      <p>Dear ${e(parentName || "Parent")},</p>
      <p>${
        replacement
          ? `We have assigned a <strong>new tutor</strong> for your tuition requirement with ${SITE.fullName}.`
          : `We are pleased to inform you that ${SITE.fullName} has assigned a suitable tutor for your tuition requirement.`
      }</p>
      <p>Our team has reviewed the tutor's profile and relevant qualifications. Please review the tutor details below.</p>

      ${
        reqRows
          ? `<div style="margin:16px 0;padding:12px 16px;background:#f5f7fb;border-radius:10px">
               <p style="margin:0 0 6px;font-weight:700;color:#17284d">Your requirement</p>
               <table style="border-collapse:collapse;font-size:14px">${reqRows}</table>
             </div>`
          : ""
      }

      <div style="margin:16px 0;border:1px solid #e3e8f0;border-radius:12px;padding:16px">
        <div style="margin:0 0 8px">${verifyBadge}</div>
        <table style="border-collapse:collapse;font-size:14px;width:100%">${profileRows}</table>
        ${qualsBlock}
        ${expBlock}
        ${bioBlock}
        ${docsBlock}
      </div>

      <p style="margin:18px 0 4px;font-weight:700;color:#17284d">Next steps</p>
      <p style="margin:0 0 16px;color:#45505f">Review the full profile in your dashboard. When you're ready, we'll arrange a free demo class. After the demo, you pay the first month to confirm regular classes.</p>

      <p><a href="${dashboardUrl}" style="display:inline-block;background:#17284d;color:#fff;padding:11px 22px;border-radius:8px;text-decoration:none;font-weight:600">View Assignment Details</a></p>

      <p style="margin-top:18px;color:#5a6676;font-size:13px">Questions about your tutor? Contact ${SITE.fullName} on WhatsApp at ${e(SITE.whatsapp)} or simply reply to this email.</p>
    `),
  };
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
