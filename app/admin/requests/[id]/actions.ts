"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { COMMISSION_RATE } from "@/lib/constants";
import { sendEmail, tutorAssignedEmail } from "@/lib/email";
import {
  sendWhatsapp,
  buildAssignmentWhatsapp,
  manualWhatsappLink,
} from "@/lib/notify/whatsapp";
import type { AssignedTutorProfile } from "@/lib/notify/tutor-profile";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Verify the caller is an admin (defence in depth on top of RLS). */
async function requireAdmin(supabase: Supabase): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const { data } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if ((data as { role?: string } | null)?.role !== "admin") {
    throw new Error("Not authorised");
  }
  return user.id;
}

function siteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

/** Move a case to a new status. Admin-only via RLS. */
export async function updateCaseStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) return;

  const supabase = await createClient();
  await supabase.from("requests").update({ status } as never).eq("id", id);
  revalidatePath(`/admin/requests/${id}`);
  revalidatePath("/admin/requests");
}

/** Add a call/case note. */
export async function addCaseNote(formData: FormData) {
  const requestId = String(formData.get("request_id") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!requestId || !note) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase
    .from("case_notes")
    .insert({ request_id: requestId, admin_id: user?.id ?? null, note } as never);
  revalidatePath(`/admin/requests/${requestId}`);
}

/** Share the selected tutors with the parent and advance the case. */
export async function shareTutors(formData: FormData) {
  const requestId = String(formData.get("request_id") ?? "");
  const tutorIds = formData.getAll("tutor_ids").map(String).filter(Boolean);
  if (!requestId || tutorIds.length === 0) return;

  const supabase = await createClient();

  // Don't create a duplicate match for a tutor already shared on this request.
  const { data: existingRows } = await supabase
    .from("matches")
    .select("tutor_id")
    .eq("request_id", requestId);
  const already = new Set(
    ((existingRows ?? []) as { tutor_id: string }[]).map((r) => r.tutor_id)
  );
  const toAdd = tutorIds.filter((t) => !already.has(t));

  if (toAdd.length) {
    await supabase.from("matches").insert(
      toAdd.map((tutor_id) => ({
        request_id: requestId,
        tutor_id,
        status: "shared",
      })) as never
    );
  }
  await supabase
    .from("requests")
    .update({ status: "tutors_shared" } as never)
    .eq("id", requestId);

  revalidatePath(`/admin/requests/${requestId}`);
  revalidatePath("/admin/requests");
}

/* ══════════════════════════════════════════════════════════════════
 * Final tutor assignment — the authoritative point where a shortlisted
 * tutor becomes THE tutor. This is where parent notifications fire.
 * ════════════════════════════════════════════════════════════════ */

type RequestContext = {
  id: string;
  contact_name: string;
  phone: string | null;
  parent_id: string | null;
  child_grade: string | null;
  mode: string | null;
  area_id: number | null;
  status: string;
  subjects: string;
};

async function loadRequestContext(
  supabase: Supabase,
  requestId: string
): Promise<RequestContext | null> {
  const { data } = await supabase
    .from("requests")
    .select(
      "id, contact_name, phone, parent_id, child_grade, mode, area_id, status, area:areas(name), request_subjects(subjects(name))"
    )
    .eq("id", requestId)
    .maybeSingle();
  if (!data) return null;
  const r = data as {
    id: string;
    contact_name: string;
    phone: string | null;
    parent_id: string | null;
    child_grade: string | null;
    mode: string | null;
    area_id: number | null;
    status: string;
    area: { name: string } | null;
    request_subjects: Array<{ subjects: { name: string } | null }> | null;
  };
  const subjects = (r.request_subjects ?? [])
    .map((x) => x.subjects?.name)
    .filter(Boolean)
    .join(", ");
  return {
    id: r.id,
    contact_name: r.contact_name,
    phone: r.phone,
    parent_id: r.parent_id,
    child_grade: r.child_grade,
    mode: r.mode,
    area_id: r.area_id,
    status: r.status,
    subjects,
  };
}

/**
 * Fire the parent notifications for an assignment and record each attempt in
 * notification_deliveries. Idempotent per (match, channel, type) via upsert, so
 * a double-click or retry never produces a duplicate message or a duplicate row.
 * Email and WhatsApp are attempted independently — one failing never blocks the
 * other, and neither ever rolls back the (already saved) assignment.
 */
async function notifyAssignment(
  supabase: Supabase,
  opts: {
    ctx: RequestContext;
    matchId: string;
    tutorId: string;
    type: "tutor_assigned" | "tutor_replaced";
    onlyChannel?: "email" | "whatsapp";
  }
) {
  const { ctx, matchId, tutorId, type, onlyChannel } = opts;

  // Authoritative, parent-safe profile (document METADATA only; no URLs).
  const { data: profileData } = await supabase.rpc(
    "assigned_tutor_profile" as never,
    { p_request: ctx.id } as never
  );
  const profile = profileData as AssignedTutorProfile | null;
  if (!profile) return; // nothing chosen yet / not readable — skip quietly

  const ref = ctx.id.slice(0, 8).toUpperCase();
  const dashboardUrl = `${siteUrl()}/parent/requests/${ctx.id}`;
  const parentName = (ctx.contact_name ?? "").trim() || "Parent";
  const replacement = type === "tutor_replaced";

  const upsertDelivery = async (row: {
    channel: "email" | "whatsapp";
    status: string;
    providerId?: string | null;
    error?: string | null;
  }) => {
    const { data: prev } = await supabase
      .from("notification_deliveries")
      .select("attempt_count")
      .eq("match_id", matchId)
      .eq("channel", row.channel)
      .eq("type", type)
      .maybeSingle();
    const attempt = ((prev as { attempt_count?: number } | null)?.attempt_count ?? 0) + 1;
    const sent = row.status === "sent" || row.status === "delivered";
    await supabase.from("notification_deliveries").upsert(
      {
        match_id: matchId,
        request_id: ctx.id,
        parent_id: ctx.parent_id,
        tutor_id: tutorId,
        channel: row.channel,
        type,
        status: row.status,
        provider_message_id: row.providerId ?? null,
        error: row.error ?? null,
        attempt_count: attempt,
        sent_at: sent ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      } as never,
      { onConflict: "match_id,channel,type" } as never
    );
  };

  // ── Email (only when the parent has an account with an email) ──
  if (!onlyChannel || onlyChannel === "email") {
    let parentEmail: string | null = null;
    if (ctx.parent_id) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("email")
        .eq("id", ctx.parent_id)
        .maybeSingle();
      parentEmail = (prof as { email?: string | null } | null)?.email ?? null;
    }

    if (parentEmail) {
      const mail = tutorAssignedEmail({
        parentName,
        profile,
        requirement: {
          ref,
          grade: ctx.child_grade,
          subjects: ctx.subjects || null,
          area: null, // area name is resolved client-side; keep the email lean
          mode: ctx.mode,
        },
        dashboardUrl,
        replacement,
      });
      const res = await sendEmail({
        to: parentEmail,
        subject: mail.subject,
        html: mail.html,
        template: type,
      });
      await upsertDelivery({
        channel: "email",
        status: res.status, // sent | failed | skipped
        providerId: res.providerId,
        error: res.error,
      });
    } else {
      await upsertDelivery({
        channel: "email",
        status: "skipped",
        error: "No parent email on file (guest request).",
      });
    }
  }

  // ── WhatsApp (manual-only until a provider is wired) ──
  if (!onlyChannel || onlyChannel === "whatsapp") {
    if (ctx.phone) {
      const res = await sendWhatsapp(ctx.phone, "");
      // not_configured → the admin sends the prefilled link by hand, so we park
      // the row as manual_pending rather than failed.
      await upsertDelivery({
        channel: "whatsapp",
        status: res.status === "not_configured" ? "manual_pending" : res.status,
        providerId: res.providerId,
        error: res.error,
      });
    } else {
      await upsertDelivery({
        channel: "whatsapp",
        status: "skipped",
        error: "No phone number on the request.",
      });
    }
  }
}

/**
 * Assign (or replace) the final tutor for a request. Validates ownership and
 * eligibility, saves the assignment idempotently, creates/updates the tuition,
 * advances the case, records history, then triggers parent notifications.
 */
export async function assignTutor(formData: FormData) {
  const supabase = await createClient();
  const adminId = await requireAdmin(supabase);

  const requestId = String(formData.get("request_id") ?? "");
  const matchId = String(formData.get("match_id") ?? "");
  const feeInput = Number(formData.get("monthly_fee") ?? "");
  if (!requestId || !matchId) return;

  const ctx = await loadRequestContext(supabase, requestId);
  if (!ctx) throw new Error("Request not found");

  // The match must belong to this request.
  const { data: matchData } = await supabase
    .from("matches")
    .select("id, request_id, tutor_id, status, proposed_fee")
    .eq("id", matchId)
    .maybeSingle();
  const match = matchData as
    | { id: string; request_id: string; tutor_id: string; status: string; proposed_fee: number | null }
    | null;
  if (!match || match.request_id !== requestId) {
    throw new Error("That tutor is not part of this request.");
  }

  // The tutor must be approved.
  const { data: tp } = await supabase
    .from("tutor_profiles")
    .select("verification_status")
    .eq("user_id", match.tutor_id)
    .maybeSingle();
  if ((tp as { verification_status?: string } | null)?.verification_status !== "approved") {
    throw new Error("Only an approved tutor can be assigned.");
  }

  // Detect replacement: a different tutor already chosen on this request.
  const { data: priorRows } = await supabase
    .from("matches")
    .select("id, tutor_id")
    .eq("request_id", requestId)
    .eq("status", "chosen");
  const prior = (priorRows ?? []) as { id: string; tutor_id: string }[];
  const priorOther = prior.find((p) => p.id !== matchId);
  const alreadyChosen = prior.some((p) => p.id === matchId);
  const type: "tutor_assigned" | "tutor_replaced" = priorOther ? "tutor_replaced" : "tutor_assigned";

  // If nothing changes (same tutor already chosen) just (re)send and return —
  // keeps a double-click from duplicating anything.
  if (!alreadyChosen) {
    // Release a previously chosen tutor (replacement): end their tuition.
    if (priorOther) {
      await supabase
        .from("tuitions")
        .update({ status: "ended", end_reason: "replaced" } as never)
        .eq("match_id", priorOther.id)
        .eq("status", "active");
      await supabase
        .from("assignment_history")
        .insert({
          request_id: requestId,
          match_id: priorOther.id,
          tutor_id: priorOther.tutor_id,
          action: "released",
          note: "Replaced by another tutor.",
          changed_by: adminId,
        } as never);
    }

    // Promote the chosen match; demote the rest (leave declined rows alone).
    await supabase.from("matches").update({ status: "chosen" } as never).eq("id", matchId);
    await supabase
      .from("matches")
      .update({ status: "not_chosen" } as never)
      .eq("request_id", requestId)
      .neq("id", matchId)
      .not("status", "in", "(declined,not_chosen)");

    // Resolve the authoritative monthly fee (admin input wins, then the
    // tutor's proposed fee). Create or update the tuition for this match.
    const fee =
      Number.isFinite(feeInput) && feeInput > 0
        ? Math.round(feeInput)
        : match.proposed_fee && match.proposed_fee > 0
          ? Math.round(Number(match.proposed_fee))
          : 0;

    const { data: existingTuition } = await supabase
      .from("tuitions")
      .select("id")
      .eq("match_id", matchId)
      .maybeSingle();
    if (existingTuition) {
      await supabase
        .from("tuitions")
        .update({ monthly_fee: fee, status: "active", end_reason: null } as never)
        .eq("id", (existingTuition as { id: string }).id);
    } else {
      await supabase.from("tuitions").insert({
        match_id: matchId,
        monthly_fee: fee,
        commission_rate: COMMISSION_RATE,
        status: "active",
      } as never);
    }

    await supabase
      .from("requests")
      .update({ status: "confirmed", assigned_admin: adminId } as never)
      .eq("id", requestId);

    await supabase.from("assignment_history").insert({
      request_id: requestId,
      match_id: matchId,
      tutor_id: match.tutor_id,
      action: priorOther ? "replaced" : "assigned",
      note: priorOther ? "Replacement tutor confirmed." : "Tutor assigned to parent.",
      changed_by: adminId,
    } as never);
  }

  // Notify the parent (idempotent). A failure here never undoes the assignment.
  await notifyAssignment(supabase, {
    ctx: { ...ctx, status: "confirmed" },
    matchId,
    tutorId: match.tutor_id,
    type,
  });

  revalidatePath(`/admin/requests/${requestId}`);
  revalidatePath("/admin/requests");
  revalidatePath(`/parent/requests/${requestId}`);
}

/** Re-send one channel of the assignment notification for the chosen tutor. */
export async function retryAssignmentNotification(formData: FormData) {
  const supabase = await createClient();
  await requireAdmin(supabase);

  const requestId = String(formData.get("request_id") ?? "");
  const matchId = String(formData.get("match_id") ?? "");
  const channel = String(formData.get("channel") ?? "") as "email" | "whatsapp";
  const type = (String(formData.get("type") ?? "tutor_assigned") as
    | "tutor_assigned"
    | "tutor_replaced");
  if (!requestId || !matchId || (channel !== "email" && channel !== "whatsapp")) return;

  const ctx = await loadRequestContext(supabase, requestId);
  if (!ctx) return;

  const { data: match } = await supabase
    .from("matches")
    .select("tutor_id, status")
    .eq("id", matchId)
    .maybeSingle();
  const m = match as { tutor_id: string; status: string } | null;
  if (!m || m.status !== "chosen") return;

  await notifyAssignment(supabase, {
    ctx,
    matchId,
    tutorId: m.tutor_id,
    type,
    onlyChannel: channel,
  });

  revalidatePath(`/admin/requests/${requestId}`);
}

/** Build the prefilled manual WhatsApp link for the admin to send by hand. */
export async function buildManualWhatsapp(
  requestId: string,
  matchId: string
): Promise<string | null> {
  const supabase = await createClient();
  await requireAdmin(supabase);

  const ctx = await loadRequestContext(supabase, requestId);
  if (!ctx || !ctx.phone) return null;

  const { data: profileData } = await supabase.rpc(
    "assigned_tutor_profile" as never,
    { p_request: requestId } as never
  );
  const profile = profileData as AssignedTutorProfile | null;
  if (!profile) return null;

  const { data: priorRows } = await supabase
    .from("matches")
    .select("id")
    .eq("request_id", requestId)
    .eq("status", "chosen");
  const replacement =
    ((priorRows ?? []) as { id: string }[]).length > 1 ? true : undefined;

  const text = buildAssignmentWhatsapp({
    parentName: (ctx.contact_name ?? "").trim() || "Parent",
    profile,
    requirement: {
      ref: requestId.slice(0, 8).toUpperCase(),
      grade: ctx.child_grade ?? "",
      subjects: ctx.subjects,
      mode: ctx.mode ?? "home",
    },
    dashboardUrl: `${siteUrl()}/parent/requests/${requestId}`,
    replacement,
  });

  // Mark the manual send as done once the admin opens the link.
  await supabase
    .from("notification_deliveries")
    .update({ status: "manual_sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() } as never)
    .eq("match_id", matchId)
    .eq("channel", "whatsapp")
    .eq("status", "manual_pending");

  return manualWhatsappLink(ctx.phone, text);
}
