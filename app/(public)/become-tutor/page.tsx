import type { Metadata } from "next";
import { TutorForm } from "./TutorForm";
import { Badge } from "@/components/ui/Card";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/dictionaries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("nav.becomeTutor"),
    description:
      "Join Bright Path as a verified tutor. Get steady students near you, paid on time. Register, verify your documents, and start receiving leads.",
  };
}

const perks: [MessageKey, MessageKey][] = [
  ["become.perk1.t", "become.perk1.b"],
  ["become.perk2.t", "become.perk2.b"],
  ["become.perk3.t", "become.perk3.b"],
];

export default async function BecomeTutorPage() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-3xl px-5 pb-28 pt-14 sm:pb-14">
      <div className="text-center">
        <Badge tone="accent">{t("become.badge")}</Badge>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">
          {t("become.title")}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-ink-600">{t("become.lead")}</p>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {perks.map(([title, body]) => (
          <div key={title} className="rounded-2xl border border-ink-200 bg-card p-4">
            <p className="font-semibold text-ink-900">{t(title)}</p>
            <p className="mt-1 text-sm text-ink-600">{t(body)}</p>
          </div>
        ))}
      </div>

      <div className="mt-10">
        <TutorForm />
      </div>
    </div>
  );
}
