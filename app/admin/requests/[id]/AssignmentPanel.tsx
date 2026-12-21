"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle, Clock, Send, MessageCircle } from "lucide-react";
import { Card, Badge } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { npr } from "@/lib/utils";
import { assignTutor, retryAssignmentNotification, buildManualWhatsapp } from "./actions";

export type PanelMatch = {
  matchId: string;
  tutorId: string;
  name: string;
  summary: string;
  verified: boolean;
  proposedFee: number | null;
  status: string;
  isChosen: boolean;
};

export type PanelDelivery = {
  channel: "email" | "whatsapp";
  type: "tutor_assigned" | "tutor_replaced";
  status: string;
  attempt_count: number;
  error: string | null;
  sent_at: string | null;
};

type Props = {
  requestId: string;
  parentName: string;
  requirement: { ref: string; grade: string; subjects: string; mode: string };
  matches: PanelMatch[];
  chosenMatchId: string | null;
  deliveries: PanelDelivery[];
  notificationType: "tutor_assigned" | "tutor_replaced";
};

const DELIVERY_UI: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" | "brand"; icon: "ok" | "warn" | "wait" }> = {
  sent: { label: "Sent", tone: "success", icon: "ok" },
  delivered: { label: "Delivered", tone: "success", icon: "ok" },
  manual_sent: { label: "Sent manually", tone: "success", icon: "ok" },
  queued: { label: "Queued", tone: "brand", icon: "wait" },
  manual_pending: { label: "Needs manual send", tone: "warning", icon: "warn" },
  skipped: { label: "Skipped", tone: "neutral", icon: "warn" },
  not_configured: { label: "Not configured", tone: "neutral", icon: "warn" },
  failed: { label: "Failed", tone: "danger", icon: "warn" },
};

export function AssignmentPanel({
  requestId,
  parentName,
  requirement,
  matches,
  chosenMatchId,
  deliveries,
  notificationType,
}: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const chosen = matches.find((m) => m.isChosen) ?? null;
  const assignable = matches.filter(
    (m) => m.status !== "declined" && m.status !== "not_chosen"
  );

  function openManualWhatsapp(matchId: string) {
    startTransition(async () => {
      const link = await buildManualWhatsapp(requestId, matchId);
      if (link) window.open(link, "_blank", "noopener,noreferrer");
      router.refresh();
    });
  }

  if (matches.length === 0) {
    return (
      <Card>
        <h3 className="font-bold text-foreground">Assign a tutor</h3>
        <p className="mt-2 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
          Shortlist and share tutors first. Once a tutor is shared, you can make
          the final assignment here and the parent will be notified.
        </p>
      </Card>
    );
  }

  return (
    <Card className="space-y-4">
      <div>
        <h3 className="font-bold text-foreground">
          {chosen ? "Assigned tutor" : "Assign a tutor"}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {chosen
            ? "This tutor has been assigned and the parent notified. You can replace them with another shared tutor if needed."
            : "Confirm the final tutor for this parent. Confirming notifies the parent by email and WhatsApp."}
        </p>
      </div>

      <ul className="space-y-3">
        {assignable.map((m) => {
          const isConfirming = confirming === m.matchId;
          const replacing = chosen && !m.isChosen;
          return (
            <li
              key={m.matchId}
              className={
                "rounded-xl border p-3 " +
                (m.isChosen ? "border-success/50 bg-success/5" : "border-border")
              }
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">{m.name}</span>
                    {m.isChosen && <Badge tone="success">Assigned</Badge>}
                    {m.verified ? (
                      <Badge tone="brand">Verified</Badge>
                    ) : (
                      <Badge tone="warning">Unverified</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{m.summary}</p>
                </div>
                {!m.isChosen && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirming(isConfirming ? null : m.matchId)}
                  >
                    {replacing ? "Replace" : "Assign"}
                  </Button>
                )}
              </div>

              {isConfirming && (
                <form
                  action={assignTutor}
                  className="mt-3 space-y-3 rounded-lg border border-border bg-card p-3"
                  onSubmit={() => setConfirming(null)}
                >
                  <input type="hidden" name="request_id" value={requestId} />
                  <input type="hidden" name="match_id" value={m.matchId} />
                  <p className="text-sm font-semibold text-foreground">
                    {replacing ? "Confirm replacement" : "Confirm assignment"}
                  </p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <Row k="Parent" v={parentName} />
                    <Row k="Requirement" v={`#${requirement.ref}`} />
                    <Row k="Grade" v={requirement.grade || "—"} />
                    <Row k="Subjects" v={requirement.subjects || "—"} />
                    <Row k="Tutor" v={m.name} />
                    <Row k="Verification" v={m.verified ? "Verified" : "Unverified"} />
                  </dl>
                  {!m.verified && (
                    <p className="flex items-start gap-1.5 rounded-md bg-warning/15 p-2 text-xs text-warning">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                      This tutor is not marked verified. Assign only if you are sure.
                    </p>
                  )}
                  <label className="block text-xs text-muted-foreground">
                    Monthly fee (NPR)
                    <input
                      type="number"
                      name="monthly_fee"
                      min={0}
                      defaultValue={m.proposedFee ?? undefined}
                      placeholder="e.g. 8000"
                      className="mt-1 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground"
                    />
                  </label>
                  <div className="flex gap-2">
                    <Button type="submit">
                      {replacing ? "Confirm replacement & notify" : "Confirm & notify parent"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setConfirming(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ul>

      {/* Delivery status for the current assignment */}
      {chosen && (
        <div className="space-y-2 border-t border-border pt-4">
          <p className="text-sm font-semibold text-foreground">Parent notifications</p>
          <ul className="space-y-2">
            {(["email", "whatsapp"] as const).map((channel) => {
              const d = deliveries.find((x) => x.channel === channel);
              const ui = d ? DELIVERY_UI[d.status] ?? DELIVERY_UI.queued : null;
              return (
                <li
                  key={channel}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm"
                >
                  <span className="flex items-center gap-2">
                    {channel === "email" ? (
                      <Send className="h-4 w-4 text-muted-foreground" aria-hidden />
                    ) : (
                      <MessageCircle className="h-4 w-4 text-muted-foreground" aria-hidden />
                    )}
                    <span className="font-medium capitalize text-foreground">{channel}</span>
                    {ui ? (
                      <Badge tone={ui.tone}>
                        {ui.icon === "ok" ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden />
                        ) : ui.icon === "wait" ? (
                          <Clock className="h-3 w-3" aria-hidden />
                        ) : (
                          <AlertCircle className="h-3 w-3" aria-hidden />
                        )}
                        {ui.label}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Not attempted</Badge>
                    )}
                    {d && d.attempt_count > 1 && (
                      <span className="text-xs text-muted-foreground">×{d.attempt_count}</span>
                    )}
                  </span>

                  <span className="flex items-center gap-2">
                    {channel === "whatsapp" &&
                      (d?.status === "manual_pending" || d?.status === "not_configured" || d?.status === "manual_sent") && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => openManualWhatsapp(chosen.matchId)}
                          disabled={pending}
                        >
                          {d?.status === "manual_sent" ? "Open again" : "Send on WhatsApp"}
                        </Button>
                      )}
                    <form action={retryAssignmentNotification}>
                      <input type="hidden" name="request_id" value={requestId} />
                      <input type="hidden" name="match_id" value={chosen.matchId} />
                      <input type="hidden" name="channel" value={channel} />
                      <input type="hidden" name="type" value={notificationType} />
                      <Button type="submit" variant="ghost">
                        Retry
                      </Button>
                    </form>
                  </span>
                </li>
              );
            })}
          </ul>
          {!deliveries.some((d) => d.channel === "whatsapp" && (d.status === "sent" || d.status === "delivered")) && (
            <p className="text-xs text-muted-foreground">
              WhatsApp auto-send isn&apos;t configured yet, so use “Send on WhatsApp” to
              deliver the prefilled message by hand.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="truncate font-medium text-foreground">{v}</dd>
    </>
  );
}
