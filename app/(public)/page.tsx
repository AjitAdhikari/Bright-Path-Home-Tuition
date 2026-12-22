import {
  ShieldCheck,
  PhoneCall,
  Star,
  BadgeCheck,
  Repeat,
  ClipboardList,
  Users,
  CalendarCheck,
  ArrowRight,
  MapPin,
  GraduationCap,
} from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { Card, Badge } from "@/components/ui/Card";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/dictionaries";

const steps: { n: string; icon: typeof ClipboardList; title: MessageKey; body: MessageKey }[] = [
  { n: "01", icon: ClipboardList, title: "home.step1.title", body: "home.step1.body" },
  { n: "02", icon: Users, title: "home.step2.title", body: "home.step2.body" },
  { n: "03", icon: CalendarCheck, title: "home.step3.title", body: "home.step3.body" },
];

const trust: { icon: typeof BadgeCheck; label: MessageKey }[] = [
  { icon: BadgeCheck, label: "home.trust.id" },
  { icon: PhoneCall, label: "home.trust.interview" },
  { icon: Star, label: "home.trust.rated" },
  { icon: Repeat, label: "home.trust.replace" },
];

// NOTE: these marketing figures are hard-coded. "12 cities" disagrees with
// the 6 cities listed below; confirm the real numbers before launch.
const stats: [string, MessageKey][] = [
  ["2,400+", "home.stat.families"],
  ["600+", "home.stat.tutors"],
  ["12", "home.stat.cities"],
];

const areas = ["Kathmandu", "Lalitpur", "Bhaktapur", "Pokhara", "Butwal", "Birgunj"] as const;

export default async function HomePage() {
  const t = await getT();
  return (
    <>
      {/* ── Hero ───────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="gradient-mesh-bg absolute inset-0 -z-10" aria-hidden />
        <div className="bg-dotted absolute inset-0 -z-10 opacity-30" aria-hidden />

        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 py-20 md:grid-cols-[1.05fr_0.95fr] md:py-28">
          <div className="animate-rise">
            <Badge tone="brand">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              {t("home.badge")}
            </Badge>
            <h1 className="mt-5 font-heading text-4xl font-extrabold leading-[1.04] tracking-tight text-foreground sm:text-5xl md:text-[3.5rem]">
              {t("home.h1a")}
              <br />
              <span className="text-primary">{t("home.h1b")}</span>{" "}
              <span className="relative inline-block">
                <span className="relative z-10">{t("home.h1c")}</span>
                {/* Highlighter stroke. Sized and placed in em so it sits under
                    the lower part of the letters at every font size; the old
                    fixed bottom-1.5 / h-3 crossed the middle of the letters on
                    phones and read as a strikethrough (QA HOME-02). */}
                <span
                  className="absolute inset-x-0 bottom-[0.04em] -z-0 h-[0.2em] rounded-sm bg-accent/35"
                  aria-hidden
                />
              </span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
              {t("home.lead")}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/find-tutor" size="lg">
                {t("nav.findTutor")} <ArrowRight className="h-4 w-4" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/become-tutor" variant="outline" size="lg">
                {t("nav.becomeTutor")}
              </ButtonLink>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{t("home.noFee")}</span>
              <span className="h-1 w-1 rounded-full bg-border" />
              <span>{t("home.freeDemo")}</span>
              <span className="h-1 w-1 rounded-full bg-border" />
              <span>{t("home.payOnConfirm")}</span>
            </div>
          </div>

          {/* Sample tutor card — the visual focal point */}
          <div className="relative animate-rise [animation-delay:120ms]">
            <div
              className="absolute -right-6 -top-6 hidden h-28 w-28 rounded-full bg-secondary/10 blur-2xl md:block"
              aria-hidden
            />
            <Card className="relative shadow-card ring-1 ring-black/[0.03]">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                  AS
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">Anita Sharma</p>
                  <p className="text-sm text-muted-foreground">{t("home.card.subjects")}</p>
                </div>
                <Badge tone="success">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> {t("home.card.verified")}
                </Badge>
              </div>
              <div className="mt-5 flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="h-4 w-4 text-secondary" aria-hidden />
                {t("home.card.place")}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                {(
                  [
                    ["4.9★", "home.card.reviews"],
                    [t("home.card.yrs"), "home.card.experience"],
                    ["NPR 8k", "home.card.perMonth"],
                  ] as [string, MessageKey][]
                ).map(([top, bottom]) => (
                  <div key={bottom} className="rounded-xl bg-muted py-3">
                    <p className="font-bold text-foreground">{top}</p>
                    <p className="text-xs text-muted-foreground">{t(bottom)}</p>
                  </div>
                ))}
              </div>
              {/* data-wa-avoid: the floating WhatsApp button used to cover the
                  "Baneshwor" badge on phones (QA HOME-02). */}
              <div
                data-wa-avoid
                className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-dashed border-secondary/40 bg-secondary/5 px-4 py-3"
              >
                <p className="text-sm font-medium text-secondary">{t("home.card.demo")}</p>
                <Badge tone="brand">{t("home.card.area")}</Badge>
              </div>
            </Card>
            {/* "148 tuitions confirmed". In the page flow on phones (it was
                hidden below 640px), floating over the card's corner from sm up. */}
            <div className="relative mt-4 inline-block rounded-2xl border border-border bg-card p-4 shadow-card sm:absolute sm:-bottom-5 sm:-left-5 sm:mt-0">
              <div className="flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-secondary" aria-hidden />
                <p className="text-xs text-muted-foreground">{t("home.thisMonth")}</p>
              </div>
              <p className="mt-1 text-2xl font-extrabold text-primary">148</p>
              <p className="text-xs text-muted-foreground">{t("home.tuitionsConfirmed")}</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Stats + trust band ─────────────────────────── */}
      <section className="border-y border-border bg-surface">
        <div className="mx-auto max-w-6xl px-5">
          <div className="grid grid-cols-3 divide-x divide-border">
            {stats.map(([value, label]) => (
              <div key={label} className="px-2 py-8 text-center sm:px-4">
                <p className="font-heading text-2xl font-extrabold text-primary sm:text-4xl">{value}</p>
                <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{t(label)}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-5 border-t border-border py-8 md:grid-cols-4">
            {trust.map((item) => (
              <div key={item.label} className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary/10 text-secondary">
                  <item.icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="text-sm font-medium text-foreground">{t(item.label)}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ───────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <Badge tone="accent">{t("home.how.badge")}</Badge>
          <h2 className="mt-4 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            {t("home.how.title")}
          </h2>
          <p className="mt-4 text-muted-foreground">{t("home.how.lead")}</p>
        </div>

        <div className="relative mt-14 grid gap-6 md:grid-cols-3">
          {/* subtle connecting line */}
          <div
            className="absolute left-0 right-0 top-[2.1rem] hidden h-px bg-gradient-to-r from-transparent via-border to-transparent md:block"
            aria-hidden
          />
          {steps.map((s) => (
            <div key={s.n} className="relative">
              <div className="mb-5 flex items-center gap-4">
                <span className="relative z-10 grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-soft">
                  <s.icon className="h-6 w-6" aria-hidden />
                </span>
                <span className="font-heading text-5xl font-extrabold text-primary/10">{s.n}</span>
              </div>
              <h3 className="font-heading text-lg font-bold text-foreground">{t(s.title)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t(s.body)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Areas ──────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 pb-10">
        <div className="gradient-brand relative overflow-hidden rounded-3xl px-6 py-10 text-primary-foreground sm:px-8 sm:py-12">
          <div className="bg-dotted absolute inset-0 opacity-[0.07]" aria-hidden />
          <div className="relative flex flex-col items-center gap-8 text-center md:flex-row md:justify-between md:text-left">
            <div className="max-w-sm">
              <h3 className="flex items-center justify-center gap-2 font-heading text-2xl font-bold md:justify-start">
                <MapPin className="h-5 w-5 text-accent" aria-hidden /> {t("home.areas.title")}
              </h3>
              <p className="mt-2 text-primary-foreground/75">{t("home.areas.lead")}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              {areas.map((a) => (
                <span
                  key={a}
                  className="rounded-full border border-primary-foreground/15 bg-primary-foreground/10 px-4 py-1.5 text-sm font-medium backdrop-blur-sm"
                >
                  {t(`city.${a}`)}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="relative overflow-hidden rounded-3xl border border-border bg-card px-6 py-12 text-center sm:px-8 sm:py-16">
          <div className="gradient-mesh-bg absolute inset-0 opacity-70" aria-hidden />
          <div className="relative">
            <h2 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              {t("home.cta.title")}
            </h2>
            <p className="mx-auto mt-4 max-w-md text-muted-foreground">{t("home.cta.lead")}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/find-tutor" size="lg">
                {t("nav.findTutor")} <ArrowRight className="h-4 w-4" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/how-it-works" variant="outline" size="lg">
                {t("home.cta.how")}
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
