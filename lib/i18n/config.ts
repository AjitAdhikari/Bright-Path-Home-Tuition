/** Supported languages. English is the default and the fallback for any
 *  string that has no Nepali translation yet. */
export const LOCALES = ["en", "ne"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Cookie (read by the server on every request) + localStorage mirror. */
export const LOCALE_COOKIE = "bp_locale";
export const LOCALE_STORAGE_KEY = "bp_locale";

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}
