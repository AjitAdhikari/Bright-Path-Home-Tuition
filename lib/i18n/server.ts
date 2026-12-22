import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./config";
import { makeT } from "./translate";

/** The visitor's language from the cookie set by the EN · नेपाली toggle. */
export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

/** t() for server components. */
export async function getT() {
  return makeT(await getLocale());
}
