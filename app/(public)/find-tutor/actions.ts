"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { limitByIp } from "@/lib/rate-limit";
import { requestSchema, toFieldErrors } from "@/lib/validation";

export type MatchedTutor = {
  user_id: string;
  full_name: string;
  bio: string | null;
  education: string | null;
  experience_years: number;
  gender: string | null;
  photo_path: string | null;
  teaches_online: boolean;
  rating_avg: number;
  matched_subjects: number;
  from_fee: number;
  subjects: string[];
};

/** `error` and every fieldErrors entry are i18n keys (lib/i18n). */
export type RequestState = {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
  requestId?: string;
  matches?: MatchedTutor[];
  mode?: "Home" | "Online";
  /** Bumped on every response so the form can re-enable its submit guard. */
  at?: number;
};

export async function submitRequest(
  _prev: RequestState,
  formData: FormData
): Promise<RequestState> {
  const at = Date.now();

  // 5 requests per 10 minutes per IP. A per-phone limit with the same numbers
  // runs inside submit_tuition_request, so it also holds across server instances.
  const rl = await limitByIp("find-tutor", 5, 10 * 60_000);
  if (!rl.ok) return { ok: false, error: "err.rateLimited", at };

  // Same schema the form validates with on the client (lib/validation.ts).
  const parsed = requestSchema.safeParse({
    contact_name: formData.get("contact_name"),
    phone: formData.get("phone"),
    child_grade: formData.get("child_grade"),
    board: formData.get("board"),
    subjects: formData.getAll("subjects"),
    area: formData.get("area"),
    full_address: formData.get("full_address"),
    mode: formData.get("mode"),
    budget: formData.get("budget"),
    gender_pref: formData.get("gender_pref"),
    notes: formData.get("notes"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "err.check",
      fieldErrors: toFieldErrors(parsed.error),
      at,
    };
  }
  const data = parsed.data;

  try {
    // A signed-in parent's request is linked to their account. Read the user
    // from the session cookie; never trust an id sent by the browser.
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // submit_tuition_request is service-role only (migration 0004), so this
    // server action, with its validation and rate limit, is the one way in.
    const admin = createAdminClient();
    const { data: result, error } = await admin.rpc("submit_tuition_request", {
      p_parent_id: user?.id ?? null,
      p_contact_name: data.contact_name,
      p_phone: data.phone,
      p_child_grade: data.child_grade,
      p_board: data.board,
      p_subjects: data.subjects,
      p_area: data.area,
      p_full_address: data.full_address,
      p_mode: data.mode,
      p_budget: data.budget,
      p_gender_pref: data.gender_pref,
      p_notes: data.notes,
    });
    if (error) {
      if (error.message?.includes("rate_limited")) {
        return { ok: false, error: "err.rateLimited", at };
      }
      throw error;
    }

    const payload = (result ?? {}) as {
      request_id?: string;
      matches?: MatchedTutor[];
    };
    return {
      ok: true,
      requestId: payload.request_id,
      matches: payload.matches ?? [],
      mode: data.mode,
      at,
    };
  } catch (e) {
    console.error("[find-tutor] submit failed", e);
    // Never block the parent on a DB hiccup — the WhatsApp fallback still works.
    return { ok: false, error: "err.saveFailed", at };
  }
}
