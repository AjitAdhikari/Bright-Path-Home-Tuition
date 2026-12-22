import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SITE } from "@/lib/constants";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/dictionaries";

const columns: { title: MessageKey; links: { href: string; label: MessageKey }[] }[] = [
  {
    title: "footer.parents",
    links: [
      { href: "/find-tutor", label: "nav.findTutor" },
      { href: "/how-it-works", label: "nav.howItWorks" },
      { href: "/fees-and-terms", label: "footer.feesTerms" },
    ],
  },
  {
    title: "footer.tutors",
    links: [
      { href: "/become-tutor", label: "nav.becomeTutor" },
      { href: "/login", label: "footer.tutorLogin" },
    ],
  },
  {
    title: "footer.company",
    links: [
      { href: "/about", label: "footer.about" },
      { href: "/privacy", label: "footer.privacy" },
    ],
  },
];

export async function Footer() {
  const t = await getT();
  return (
    <footer className="mt-24 border-t border-border bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="max-w-xs">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-ink-600">{t("footer.blurb")}</p>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <h4 className="text-sm font-semibold text-ink-900">{t(col.title)}</h4>
            <ul className="mt-4 space-y-2.5">
              {col.links.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="text-sm text-ink-500 transition-colors hover:text-brand-700"
                  >
                    {t(l.label)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-ink-200">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE.fullName}. {t("footer.madeIn")}
          </p>
          <div className="flex items-center gap-4 sm:justify-end">
            <p>{t("footer.tagline")}</p>
            <ThemeToggle />
          </div>
        </div>
      </div>
    </footer>
  );
}
