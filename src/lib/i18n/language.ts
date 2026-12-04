import type { Language as BackendLanguage } from "../bindings";
import { FALLBACK_LANGUAGE, LANGUAGES, type Language } from "./languages";

export type { Language };

/** What the user picked in the settings: follow the system, or a fixed language. */
export type LanguageChoice = "system" | Language;

export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ["system", ...LANGUAGES.map((language) => language.code)];

const info = (language: Language) => LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];

/** The language's own name ("Italiano"). */
export const languageName = (language: Language): string => info(language).name;

/** The locale `Intl` formats dates and numbers with. */
export const intlLocaleOf = (language: Language): string => info(language).intl;

const normalise = (locale: string) => locale.trim().toLowerCase().replace(/_/g, "-");
const primary = (tag: string) => tag.split("-")[0];

/**
 * The UI language for a system locale ("it-IT", "it_CH", "pt-BR"): the language with that exact
 * code, else the first one with the same primary language, else English.
 */
export function languageOf(locale: string | null | undefined): Language {
  if (!locale?.trim()) return FALLBACK_LANGUAGE;
  const tag = normalise(locale);
  return (
    LANGUAGES.find((l) => l.code === tag)?.code ??
    LANGUAGES.find((l) => tag.startsWith(`${l.code}-`))?.code ??
    LANGUAGES.find((l) => primary(l.code) === primary(tag))?.code ??
    FALLBACK_LANGUAGE
  );
}

export function resolveLanguage(choice: LanguageChoice, systemLocale: string | null | undefined): Language {
  return choice === "system" ? languageOf(systemLocale) : choice;
}

/** Anything that is not a known choice (a stale or hand-edited stored value) follows the system. */
export function parseChoice(value: unknown): LanguageChoice {
  return LANGUAGE_CHOICES.find((choice) => choice === value) ?? "system";
}

/**
 * The language for the backend's own texts (native menu, CI and fetch messages), which are written
 * in Rust: the same language where the backend has it, English otherwise.
 */
export function backendLanguageOf(language: Language): BackendLanguage {
  const backend: readonly BackendLanguage[] = ["en", "it"];
  return backend.find((code) => code === language) ?? "en";
}
