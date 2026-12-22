import type { Metadata } from "next";
import { RequestForm } from "./RequestForm";
import { Badge } from "@/components/ui/Card";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/dictionaries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("nav.findTutor"),
    description:
      "Post what your child needs. We call to verify, then send 2–3 verified tutors. Free demo, pay only when you confirm.",
  };
}

const assurances: MessageKey[] = ["find.assure1", "find.assure2", "find.assure3", "find.assure4"];

export default async function FindTutorPage() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-3xl px-5 pb-28 pt-14 sm:pb-14">
      <div className="text-center">
        <Badge tone="brand">{t("find.badge")}</Badge>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">
          {t("find.title")}
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-ink-600">{t("find.lead")}</p>
      </div>

      <ul className="mx-auto mt-8 grid max-w-xl gap-2.5 sm:grid-cols-2">
        {assurances.map((a) => (
          <li key={a} className="flex items-start gap-2 text-sm text-ink-600">
            <span className="mt-0.5 text-brand-600" aria-hidden>✓</span>
            {t(a)}
          </li>
        ))}
      </ul>

      <div className="mt-10">
        <RequestForm />
      </div>
    </div>
  );
}
