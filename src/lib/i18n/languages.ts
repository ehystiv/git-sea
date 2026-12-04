import { en, type Messages } from "./en";
import { it } from "./it";
import type { Translation } from "./translation";

/**
 * The languages of the UI. To add one, write its texts in `<code>.ts` (see TRANSLATING.md) and add
 * an entry here; nothing else in the app needs to change.
 */
export interface LanguageInfo {
  /** BCP 47 code, lower case for the language ("de", "pt-br", "zh-hans"). Also the file name. */
  code: string;
  /** The language's name in the language itself, as the settings show it: "Deutsch", not "German". */
  name: string;
  /** The locale `Intl` formats dates and numbers with ("de-DE"). */
  intl: string;
  /** The texts. English is complete; any other language may leave texts out, and they show in English. */
  messages: Messages | Translation;
}

export const LANGUAGES = [
  { code: "en", name: "English", intl: "en-US", messages: en },
  { code: "it", name: "Italiano", intl: "it-IT", messages: it },
] as const satisfies readonly LanguageInfo[];

/** A language the UI is available in. */
export type Language = (typeof LANGUAGES)[number]["code"];

/** The language every other one falls back to, for texts it leaves out and for systems in a language the UI lacks. */
export const FALLBACK_LANGUAGE: Language = "en";
