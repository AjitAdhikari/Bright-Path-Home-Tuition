import { notFound } from "next/navigation";
import { Card, StatusBadge, Badge } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { createClient } from "@/lib/supabase/server";
import {
  CASE_STATUS,
  CASE_STATUS_LABEL,
  type CaseStatus,
} from "@/lib/constants";
import { npr, prettyDate } from "@/lib/utils";
import type { MatchedTutor } from "@/app/(public)/find-tutor/actions";
import { updateCaseStatus, addCaseNote, shareTutors } from "./actions";
import { AssignmentPanel, type PanelMatch, type PanelDelivery } from "./AssignmentPanel";

type RequestRow = {
  id: string;
  contact_name: string;
  phone: string;
  child_grade: string;
  board: string | null;
  mode: string;
  budget: number | null;
  gender_pref: string;
  full_address: string | null;
  area_text: string | null;
  notes: string | null;
  status: CaseStatus;
  created_at: string;
  area: { name: string } | null;
  request_subjects: Array<{ subjects: { name: string } | null }> | null;
};

type NoteRow = { id: string; note: string; created_at: string };

export default async function CaseDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data } = await supabase
    .from("requests")
    .select(
      "id, contact_name, phone, child_grade, board, mode, budget, gender_pref, full_address, area_text, notes, status, created_at, area:areas(name), request_subjects(subjects(name))"
    )
    .eq("id", id)
    .maybeSingle();

  const request = data as RequestRow | null;
  if (!request) notFound();

  const [{ data: matchData }, { data: noteData }] = await Promise.all([
    supabase.rpc("match_tutors_admin" as never, { p_request: id } as never),
    supabase
      .from("case_notes")
      .select("id, note, created_at")
      .eq("request_id", id)
      .order("created_at", { ascending: false }),
  ]);

  const matches = (matchData ?? []) as MatchedTutor[];
  const notes = (noteData ?? []) as NoteRow[];
  const subjects = (request.request_subjects ?? [])
    .map((r) => r.subjects?.name)
    .filter(Boolean)
    .join(", ");

  // ── Shared matches + assignment state (for the AssignmentPanel) ──
  const { data: smData } = await supabase
    .from("matches")
    .select("id, tutor_id, status, proposed_fee, created_at")
    .eq("request_id", id)
    .order("created_at", { ascending: true });
  const sharedMatches = (smData ?? []) as {
    id: string;
    tutor_id: string;
    status: string;
    proposed_fee: number | null;
    created_at: string;
  }[];

  const tutorIds = [...new Set(sharedMatches.map((m) => m.tutor_id))];
  const tutorInfo = new Map<
    string,
    { name: string; verified: boolean; exp: number; education: string | null }
  >();
  if (tutorIds.length) {
    const { data: tpData } = await supabase
      .from("tutor_profiles")
      .select("user_id, verification_status, experience_years, education, profiles!tutor_profiles_user_id_fkey(full_name)")
      .in("user_id", tutorIds);
    for (const row of (tpData ?? []) as Array<{
      user_id: string;
      verification_status: string | null;
      experience_years: number | null;
      education: string | null;
      profiles: { full_name: string } | null;
    }>) {
      tutorInfo.set(row.user_id, {
        name: row.profiles?.full_name ?? "Tutor",
        verified: row.verification_status === "approved",
        exp: Number(row.experience_years ?? 0),
        education: row.education,
      });
    }
  }

  const { data: delivData } = await supabase
    .from("notification_deliveries")
    .select("channel, type, status, attempt_count, error, sent_at, match_id")
    .eq("request_id", id);
  const allDeliveries = (delivData ?? []) as Array<PanelDelivery & { match_id: string }>;

  const chosen = sharedMatches.find((m) => m.status === "chosen") ?? null;
  const panelMatches: PanelMatch[] = sharedMatches.map((m) => {
    const info = tutorInfo.get(m.tutor_id);
    const summary =
      [
        info?.education,
        info?.exp ? `${info.exp} yrs` : null,
        m.proposed_fee != null ? `${npr(Number(m.proposed_fee))}/mo` : null,
      ]
        .filter(Boolean)
        .join(" · ") || "Shared tutor";
    return {
      matchId: m.id,
      tutorId: m.tutor_id,
      name: info?.name ?? "Tutor",
      summary,
      verified: Boolean(info?.verified),
      proposedFee: m.proposed_fee != null ? Number(m.proposed_fee) : null,
      status: m.status,
      isChosen: m.status === "chosen",
    };
  });
  const deliveries: PanelDelivery[] = chosen
    ? allDeliveries
        .filter((d) => d.match_id === chosen.id)
        .map(({ channel, type, status, attempt_count, error, sent_at }) => ({
          channel,
          type,
          status,
          attempt_count,
          error,
          sent_at,
        }))
    : [];
  const notificationType = deliveries[0]?.type ?? "tutor_assigned";

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-6">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">
                Case #{id.slice(0, 8)} · {prettyDate(request.created_at)}
              </p>
              <h2 className="text-xl font-bold text-foreground">
                {request.contact_name}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {request.child_grade}
                {subjects && ` · ${subjects}`} ·{" "}
                <span className="capitalize">{request.mode}</span> tuition
              </p>
            </div>
            <StatusBadge
              status={request.status}
              label={CASE_STATUS_LABEL[request.status]}
            />
          </div>
          {/* Everything the parent typed. All values render as React text
              nodes (escaped), never as HTML — no dangerouslySetInnerHTML. */}
          <dl className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <Detail k="Phone" v={request.phone} />
            <Detail k="Mode" v={request.mode === "online" ? "Online" : "Home"} />
            <Detail k="Class / level" v={request.child_grade} />
            <Detail k="School board" v={request.board ?? "—"} />
            <Detail k="Subjects" v={subjects || "—"} />
            <Detail k="Budget" v={request.budget ? `${npr(request.budget)}/mo` : "—"} />
            <Detail
              k="Area / tole"
              v={request.area_text || request.area?.name || "—"}
              note={
                request.mode === "home" && !request.area
                  ? "Not one of our listed areas: no automatic matches, so hand-pick tutors."
                  : undefined
              }
            />
            <Detail
              k="Tutor gender preference"
              v={
                request.gender_pref === "any"
                  ? "Any"
                  : request.gender_pref.charAt(0).toUpperCase() + request.gender_pref.slice(1)
              }
            />
            <div className="sm:col-span-2">
              <Detail k="Full address (admin only)" v={request.full_address || "—"} />
            </div>
          </dl>

          <div className="mt-5 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">Parent&apos;s notes (&quot;Anything else?&quot;)</p>
            {request.notes ? (
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
                {request.notes}
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">None</p>
            )}
          </div>
        </Card>

        {/* Shortlist tutors */}
        <Card>
          <h3 className="font-bold text-foreground">Shortlist tutors</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Tick the tutors that fit, then share them with the parent.
          </p>
          {matches.length === 0 ? (
            <p className="mt-4 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
              No verified tutors match this requirement yet. Add tutors or widen
              the criteria.
            </p>
          ) : (
            <form action={shareTutors} className="mt-4">
              <input type="hidden" name="request_id" value={id} />
              <ul className="space-y-3">
                {matches.map((t) => {
                  const overBudget =
                    request.budget != null && t.from_fee > request.budget;
                  const genderMismatch =
                    request.gender_pref !== "any" &&
                    (t.gender ?? "").trim() !== "" &&
                    t.gender!.toLowerCase() !==
                      request.gender_pref.toLowerCase();
                  return (
                    <li
                      key={t.user_id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"
                    >
                      <label className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          name="tutor_ids"
                          value={t.user_id}
                          className="h-4 w-4 accent-[var(--primary)]"
                        />
                        <span>
                          <span className="font-semibold text-foreground">
                            {t.full_name}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {t.subjects.join(", ")} · {t.experience_years} yrs ·{" "}
                            {t.rating_avg > 0 ? `${t.rating_avg}★ · ` : ""}
                            from {npr(t.from_fee)}
                          </span>
                        </span>
                      </label>
                      <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                        {overBudget && (
                          <Badge tone="warning">Over budget</Badge>
                        )}
                        {genderMismatch && (
                          <Badge tone="warning">Gender differs</Badge>
                        )}
                        <Badge tone="success">Verified</Badge>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <Button type="submit" className="mt-4">
                Share selected with parent
              </Button>
            </form>
          )}
        </Card>

        <AssignmentPanel
          requestId={id}
          parentName={request.contact_name}
          requirement={{
            ref: id.slice(0, 8).toUpperCase(),
            grade: request.child_grade,
            subjects,
            mode: request.mode,
          }}
          matches={panelMatches}
          chosenMatchId={chosen?.id ?? null}
          deliveries={deliveries}
          notificationType={notificationType}
        />
      </div>

      <div className="space-y-6">
        {/* Move status */}
        <Card>
          <h3 className="font-bold text-foreground">Move status</h3>
          <form action={updateCaseStatus} className="mt-3 space-y-3">
            <input type="hidden" name="id" value={id} />
            <select
              name="status"
              defaultValue={request.status}
              className="w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm text-foreground"
            >
              {CASE_STATUS.map((s) => (
                <option key={s} value={s}>
                  {CASE_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline" className="w-full">
              Update status
            </Button>
          </form>
        </Card>

        {/* Call notes */}
        <Card>
          <h3 className="font-bold text-foreground">Call notes</h3>
          <form action={addCaseNote} className="mt-3 space-y-3">
            <input type="hidden" name="request_id" value={id} />
            <textarea
              name="note"
              required
              className="min-h-24 w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground"
              placeholder="What did the parent say?"
            />
            <Button type="submit" variant="outline" className="w-full">
              Add note
            </Button>
          </form>

          {notes.length > 0 && (
            <ul className="mt-4 space-y-3 text-sm">
              {notes.map((n) => (
                <li key={n.id} className="rounded-xl bg-muted p-3">
                  <p className="text-foreground">{n.note}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {prettyDate(n.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Detail({ k, v, note }: { k: string; v: string; note?: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="break-words font-medium text-foreground">{v}</dd>
      {note && <dd className="mt-0.5 text-xs text-warning">{note}</dd>}
    </div>
  );
}

/** Tab title: "Case details · Admin · Bright Path" (template in app/admin/layout.tsx). */
export const metadata: import("next").Metadata = { title: "Case details" };
