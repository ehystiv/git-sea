import { describe, expect, it } from "vitest";
import { en } from "./en";
import { LANGUAGES } from "./languages";
import { compare, withFallback } from "./translation";

describe("languages", () => {
  it("has English first, as the reference", () => {
    expect(LANGUAGES[0].code).toBe("en");
    expect(LANGUAGES[0].messages).toBe(en);
  });

  it("has unique, lower-case BCP 47 codes", () => {
    const codes = LANGUAGES.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) {
      expect(code).toMatch(/^[a-z]{2,3}(-[a-z0-9]+)*$/);
      expect(Intl.getCanonicalLocales(code)).toHaveLength(1);
    }
  });

  it("has a name and a valid Intl locale for each language", () => {
    for (const language of LANGUAGES) {
      expect(language.name.trim()).not.toBe("");
      expect(Intl.getCanonicalLocales(language.intl)).toHaveLength(1);
    }
  });
});

describe("translations", () => {
  const partial = { settings: { title: "Einstellungen" }, time: { minutes: (n: number) => `${n} Min.` } };

  it("fill the texts they leave out with English", () => {
    const messages = withFallback(partial);
    expect(messages.settings.title).toBe("Einstellungen");
    expect(messages.settings.close).toBe(en.settings.close);
    expect(messages.time.minutes(5)).toBe("5 Min.");
    expect(messages.time.hours(2)).toBe(en.time.hours(2));
  });

  it("ignore a text of the wrong kind", () => {
    const wrong = { time: { minutes: "Min." } } as unknown as Parameters<typeof withFallback>[0];
    expect(withFallback(wrong).time.minutes(5)).toBe(en.time.minutes(5));
    expect(compare(wrong).extra).toEqual(["time.minutes:text"]);
  });

  it("count the texts left out", () => {
    const { missing, extra, total } = compare(partial);
    expect(extra).toEqual([]);
    expect(missing).toHaveLength(total - 2);
  });
});
