import { en, ne, type MessageKey } from "./dictionaries";
import type { Locale } from "./config";

const DICTS: Record<Locale, Partial<Record<MessageKey, string>>> = { en, ne };

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Build t() for a locale. Lookup order: chosen language → English → the key
 * itself. The last step lets a plain sentence pass through unchanged, e.g. a
 * server error naming a specific file.
 * `{name}` placeholders are filled from `vars`.
 */
export function makeT(locale: Locale): Translate {
  const dict = DICTS[locale];
  return (key, vars) => {
    let s = dict[key as MessageKey] ?? en[key as MessageKey] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    }
    return s;
  };
}
