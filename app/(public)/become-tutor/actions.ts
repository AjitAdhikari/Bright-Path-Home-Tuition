"use server";

import { createAdminClient } from "@/lib/supabase/server";
import { sendEmail, applicationReceivedEmail } from "@/lib/email";
import { DOC_TYPES, AGREEMENT_VERSION } from "@/lib/constants";
import { safeStorageName, checkDocFile } from "@/lib/uploads";
import { limitByIp } from "@/lib/rate-limit";
import { tutorSchema, toFieldErrors } from "@/lib/validation";

/** `error` and fieldErrors are i18n keys, or (for document problems) a plain
 *  English sentence naming the file; the form renders either with t(). */
export type TutorState = {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  applicationNumber?: string;
};

/**
 * Public tutor application — NO login required and NO auth account created.
 * Writes a `tutor_applicants` row and uploads the documents to the private
 * bucket under applicants/<id>/… using the service-role key. The Supabase auth
 * user is provisioned only when an admin approves (see app/admin/applicants).
 */
export async function submitApplication(
  _prev: TutorState,
  formData: FormData
): Promise<TutorState> {
  // Throttle application spam: 5 submissions / 10 min per client.
  const rl = await limitByIp("become-tutor", 5, 10 * 60_000);
  if (!rl.ok) {
    return {
      ok: false,
      error: "err.rateLimited",
    };
  }

  // Same schema the form validates with on the client (lib/validation.ts).
  const parsed = tutorSchema.safeParse({
    full_name: formData.get("full_name"),
    phone: formData.get("phone"),
    email: formData.get("email"),
    education: formData.get("education"),
    experience_years: formData.get("experience_years"),
    gender: formData.get("gender"),
    levels: formData.getAll("levels"),
    areas: formData.get("areas"),
    bio: formData.get("bio"),
    agreement_accepted: formData.get("agreement_accepted"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "err.check",
      fieldErrors: toFieldErrors(parsed.error),
    };
  }
  const d = parsed.data;

  // Collect + validate files per doc type (CV, ID and academic certificates
  // are required). Each file is checked for size, extension AND its real type
  // from the bytes, so a renamed .exe is rejected even with a .pdf name.
  const collected: { docType: string; file: File; bytes: Uint8Array; mime: string }[] = [];
  for (const spec of DOC_TYPES) {
    const files = formData.getAll(spec.type).filter((f): f is File => f instanceof File && f.size > 0);
    if (spec.requirement === "required" && files.length === 0) {
      return {
        ok: false,
        error: "err.docRequired",
        fieldErrors: { [spec.type]: ["err.docRequired"] },
      };
    }
    for (const file of spec.multiple ? files : files.slice(0, 1)) {
      const checked = await checkDocFile(spec.type, file);
      if (!checked.ok) {
        return { ok: false, error: checked.error, fieldErrors: { [spec.type]: [checked.error] } };
      }
      collected.push({ docType: spec.type, file, bytes: checked.bytes, mime: checked.mime });
    }
  }

  const admin = createAdminClient();

  // Shared applicant fields for both first-time and resubmission paths.
  const fields = {
    full_name: d.full_name,
    phone: d.phone,
    education: d.education,
    experience_years: d.experience_years,
    gender: d.gender.toLowerCase(),
    bio: d.bio,
    areas: d.areas,
    levels: d.levels.join(", "),
    // Immutable agreement snapshot. The server pins the version and sets the
    // authoritative acceptance timestamp — the client value is not trusted.
    agreement_accepted: true,
    agreement_accepted_at: new Date().toISOString(),
    agreement_version: AGREEMENT_VERSION,
    agreement_teacher_name: d.full_name,
  };

  // Look for an existing OPEN application for this email. A review already in
  // progress can't be resubmitted over, but one the admin sent back
  // ("changes_requested") can — we update it in place and reset it to pending.
  const { data: existing } = await admin
    .from("tutor_applicants")
    .select("id, status, application_number")
    .eq("email", d.email)
    .in("status", ["pending_review", "under_review", "changes_requested"])
    .maybeSingle();

  if (existing && (existing.status as string) !== "changes_requested") {
    return {
      ok: false,
      error: "err.duplicateApplication",
    };
  }

  let applicantId: string;
  let applicationNumber: string;

  if (existing) {
    // Resubmission after changes were requested: update the row, clear the
    // admin feedback, and move it back into the review queue.
    applicantId = existing.id as string;
    applicationNumber = existing.application_number as string;

    const { error: updErr } = await admin
      .from("tutor_applicants")
      .update({
        ...fields,
        status: "pending_review",
        admin_feedback: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", applicantId);
    if (updErr) {
      return { ok: false, error: "err.saveFailedTutor" };
    }

    // Replace the previous documents: delete old storage objects + rows so the
    // freshly uploaded files below are the only ones the admin reviews.
    const { data: oldDocs } = await admin
      .from("applicant_documents")
      .select("storage_path")
      .eq("applicant_id", applicantId);
    const oldPaths = ((oldDocs ?? []) as { storage_path: string }[])
      .map((o) => o.storage_path)
      .filter(Boolean);
    if (oldPaths.length) {
      await admin.storage.from("tutor-documents").remove(oldPaths);
      await admin.from("applicant_documents").delete().eq("applicant_id", applicantId);
    }
  } else {
    // 1. First-time application: create the applicant.
    const { data: created, error: insErr } = await admin
      .from("tutor_applicants")
      .insert({ ...fields, email: d.email })
      .select("id, application_number")
      .single();

    if (insErr || !created) {
      return { ok: false, error: "err.saveFailedTutor" };
    }
    applicantId = created.id as string;
    applicationNumber = created.application_number as string;
  }

  // 2. Upload each document and record it.
  for (const { docType, file, bytes, mime } of collected) {
    const safeName = safeStorageName(file.name);
    const path = `applicants/${applicantId}/${docType}-${Date.now()}-${safeName}`;
    const { error: upErr } = await admin.storage
      .from("tutor-documents")
      .upload(path, bytes, { contentType: mime, upsert: false });
    if (upErr) continue; // skip a failed file rather than losing the whole application
    await admin.from("applicant_documents").insert({
      applicant_id: applicantId,
      doc_type: docType,
      storage_path: path,
      file_name: file.name,
      mime_type: mime,
      size_bytes: bytes.byteLength,
    });
  }

  // 3. Acknowledge by email — strictly best-effort. The application is already
  //    saved; never let a slow/unreachable mail server hold up the response (it
  //    would freeze the submit button on "Submitting…"). Cap the wait, and if it
  //    overruns let the send finish in the background. Delivery is still audited
  //    in email_notifications, so a miss here is visible to admins.
  try {
    const mail = applicationReceivedEmail(d.full_name);
    const send = sendEmail({
      to: d.email,
      subject: mail.subject,
      html: mail.html,
      template: "application_received",
    });
    send.catch(() => {}); // swallow late rejection if the race below wins
    await Promise.race([
      send,
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);
  } catch {
    /* best-effort */
  }

  return { ok: true, applicationNumber };
}
