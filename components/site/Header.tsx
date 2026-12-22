"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ButtonLink } from "@/components/ui/Button";
import { useLocale } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/dictionaries";
import { cn } from "@/lib/utils";

const nav: { href: string; label: MessageKey }[] = [
  { href: "/how-it-works", label: "nav.howItWorks" },
  { href: "/become-tutor", label: "nav.forTutors" },
  { href: "/fees-and-terms", label: "nav.fees" },
  { href: "/about", label: "nav.safety" },
];

/** True for the page itself and anything under it (/about, /about/x). */
function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * EN · नेपाली switch. A radio-style pair: each option says which language it
 * is in that language, and the chosen one is marked for screen readers.
 */
function LanguageToggle({ className }: { className?: string }) {
  const { locale, setLocale, t, switching } = useLocale();
  return (
    <div
      role="group"
      aria-label={t("nav.language")}
      className={cn(
        "inline-flex min-h-10 items-center rounded-full border border-border p-0.5 text-sm font-medium",
        switching && "opacity-70",
        className
      )}
    >
      {(
        [
          ["en", "EN", "English"],
          ["ne", "नेपाली", "नेपाली"],
        ] as const
      ).map(([code, label, full]) => (
        <button
          key={code}
          type="button"
          lang={code}
          onClick={() => setLocale(code)}
          aria-pressed={locale === code}
          aria-label={full}
          className={cn(
            "min-h-9 rounded-full px-3 transition-colors",
            code === "ne" && "font-devanagari",
            locale === code
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-muted"
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() ?? "/";
  const { t } = useLocale();

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
        <Logo />

        <nav
          className="hidden items-center gap-8 text-[15px] font-medium md:flex"
          aria-label={t("nav.main")}
        >
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative py-1 transition-colors hover:text-primary",
                  // Underline marks the current page; colour alone isn't enough.
                  "after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-primary after:transition-opacity",
                  active
                    ? "font-semibold text-primary after:opacity-100"
                    : "text-foreground/80 after:opacity-0"
                )}
              >
                {t(item.label)}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <LanguageToggle className="hidden lg:inline-flex" />
          <ButtonLink
            href="/login"
            variant="ghost"
            size="sm"
            className="hidden sm:inline-flex"
            aria-current={isActive(pathname, "/login") ? "page" : undefined}
          >
            {t("nav.login")}
          </ButtonLink>
          <ButtonLink
            href="/find-tutor"
            variant="primary"
            size="sm"
            className="hidden sm:inline-flex"
            aria-current={isActive(pathname, "/find-tutor") ? "page" : undefined}
          >
            {t("nav.findTutor")}
          </ButtonLink>

          {/* Mobile menu toggle */}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? t("nav.closeMenu") : t("nav.openMenu")}
            className="grid h-11 w-11 place-items-center rounded-lg border border-border text-foreground transition-colors hover:bg-muted md:hidden"
          >
            {open ? (
              <X className="h-5 w-5" aria-hidden />
            ) : (
              <Menu className="h-5 w-5" aria-hidden />
            )}
          </button>
        </div>
      </div>

      {/* Mobile nav sheet */}
      {open && (
        <div
          id="mobile-nav"
          className="animate-rise border-t border-border bg-background/95 px-5 py-4 backdrop-blur-xl md:hidden"
        >
          <nav className="flex flex-col gap-1" aria-label={t("nav.mobile")}>
            {nav.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-lg border-l-4 px-3 py-3 text-base font-medium transition-colors hover:bg-muted",
                    active
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-transparent text-foreground"
                  )}
                >
                  {t(item.label)}
                </Link>
              );
            })}
          </nav>
          <div className="mt-3 flex flex-col gap-2.5 border-t border-border pt-4">
            {/* Language switch: missing from the mobile menu before (QA LANG-01). */}
            <div className="flex items-center justify-between gap-3 px-1 pb-1">
              <span className="text-sm text-muted-foreground">{t("nav.language")}</span>
              <LanguageToggle />
            </div>
            <ButtonLink
              href="/find-tutor"
              variant="primary"
              size="md"
              className="w-full"
              onClick={() => setOpen(false)}
            >
              {t("nav.findTutor")}
            </ButtonLink>
            <ButtonLink
              href="/become-tutor"
              variant="outline"
              size="md"
              className="w-full"
              onClick={() => setOpen(false)}
            >
              {t("nav.becomeTutor")}
            </ButtonLink>
            <ButtonLink
              href="/login"
              variant="ghost"
              size="md"
              className="w-full"
              onClick={() => setOpen(false)}
            >
              {t("nav.login")}
            </ButtonLink>
          </div>
        </div>
      )}
    </header>
  );
}
