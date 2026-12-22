"use client";

import { Card, Badge } from "@/components/ui/Card";
import { npr } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import type { MatchedTutor } from "@/app/(public)/find-tutor/actions";

type Mode = "Home" | "Online";

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * One matched tutor. The badge shows the mode the PARENT asked for. It used to
 * show "Online" whenever the tutor could also teach online, which read as a
 * mismatch on a Home request (QA FT-17).
 */
export function MatchCard({ tutor, mode }: { tutor: MatchedTutor; mode?: Mode }) {
  const t = useT();
  return (
    <Card className="flex flex-col gap-4 transition-shadow hover:shadow-lift">
      <div className="flex items-start gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-100 text-base font-bold text-brand-700">
          {initials(tutor.full_name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-bold text-ink-900">{tutor.full_name}</p>
            <Badge tone="brand">{t("match.verified")}</Badge>
          </div>
          <p className="mt-0.5 text-sm text-ink-600">
            {tutor.education || t("match.fallbackEdu")}
            {tutor.experience_years > 0 && ` · ${t("match.yrs", { n: tutor.experience_years })}`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {tutor.subjects.map((s) => (
          <span
            key={s}
            className="rounded-[6px] bg-ink-100 px-2 py-0.5 text-[13px] font-semibold text-ink-700"
          >
            {t(`opt.${s}`)}
          </span>
        ))}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-ink-200 pt-4 text-sm">
        <span className="font-semibold text-ink-900">
          {tutor.rating_avg > 0 ? `${Number(tutor.rating_avg).toFixed(1)}★` : t("match.new")}
        </span>
        <span className="text-ink-600">
          {t("match.from")} <strong className="text-ink-900">{npr(tutor.from_fee)}</strong>
          {t("match.perMonth")}
        </span>
        {mode && (
          <Badge tone={mode === "Online" ? "accent" : "neutral"}>
            {mode === "Online" ? t("match.online") : t("match.home")}
          </Badge>
        )}
      </div>
    </Card>
  );
}

export function MatchList({ matches, mode }: { matches: MatchedTutor[]; mode?: Mode }) {
  const t = useT();
  if (!matches.length) {
    return (
      <Card className="text-center">
        <p className="font-semibold text-ink-900">{t("match.noneTitle")}</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-ink-600">{t("match.noneBody")}</p>
      </Card>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {matches.map((m) => (
        <MatchCard key={m.user_id} tutor={m} mode={mode} />
      ))}
    </div>
  );
}
