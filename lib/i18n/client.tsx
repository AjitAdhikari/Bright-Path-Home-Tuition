"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LOCALE_COOKIE, LOCALE_STORAGE_KEY, isLocale, type Locale } from "./config";
import { makeT, type Translate } from "./translate";

type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: Translate; switching: boolean };
const LocaleContext = createContext<Ctx | null>(null);

function persist(locale: Locale) {
  // 1 year; Lax so it is sent on normal navigation. Not HttpOnly: the toggle
  // writes it here, and it holds no secret.
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* private mode */
  }
}

/**
 * Holds the current language for client components. The server reads the
 * same choice from the cookie, so the first paint is already in the right
 * language (no flash, no hydration mismatch).
 *
 * Switching updates client text instantly, then router.refresh() re-renders
 * the server components. Client components stay mounted, so anything already
 * typed into a form is kept.
 */
export function LocaleProvider({ initial, children }: { initial: Locale; children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initial);
  const [switching, startTransition] = useTransition();
  const router = useRouter();

  const setLocale = useCallback(
    (next: Locale) => {
      if (next === locale) return;
      persist(next);
      setLocaleState(next);
      document.documentElement.lang = next;
      startTransition(() => router.refresh());
    },
    [locale, router]
  );

  // If the cookie was cleared but localStorage still remembers a choice
  // (e.g. cookies wiped on another tab), restore it once.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (isLocale(saved) && saved !== initial && !document.cookie.includes(`${LOCALE_COOKIE}=`)) {
        setLocale(saved);
      }
    } catch {
      /* ignore */
    }
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(() => ({ locale, setLocale, t: makeT(locale), switching }), [locale, setLocale, switching]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error("useLocale must be used inside <LocaleProvider>");
  return ctx;
}

/** t() for client components. */
export function useT() {
  return useLocale().t;
}
