import { describe, expect, it } from "vitest";
import { formatAgo, formatRelative } from "../format";
import { en } from "./en";
import { it as itMessages } from "./it";
import { LANGUAGES } from "./languages";
import { compare, textPaths } from "./translation";

/** Languages the maintainers keep complete: every text must be translated. */
const COMPLETE = ["en", "it"];

describe("messages", () => {
  it("has the same texts in Italian as in English", () => {
    expect(textPaths(itMessages).sort()).toEqual(textPaths(en).sort());
  });

  for (const language of LANGUAGES) {
    it(`${language.code}: has no text that English lacks, nor of another kind`, () => {
      expect(compare(language.messages).extra).toEqual([]);
    });
  }

  for (const code of COMPLETE) {
    it(`${code}: translates every text`, () => {
      const language = LANGUAGES.find((l) => l.code === code);
      expect(language && compare(language.messages).missing).toEqual([]);
    });
  }

  it("leaves no text empty except where meant", () => {
    const empty = textPaths(en).filter((key) => key.endsWith(":text")).filter((key) => {
      const value = key.slice(0, -":text".length).split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en);
      return value === "";
    });
    expect(empty).toEqual(["ci.tokenHint.Jenkins:text"]);
  });
});

describe("relative times", () => {
  const now = Date.UTC(2026, 9, 17);
  const ago = (seconds: number) => now / 1000 - seconds;

  it("writes compact ages in each language", () => {
    expect(formatRelative(ago(3 * 86_400), now, en)).toBe("3d");
    expect(formatRelative(ago(3 * 86_400), now, itMessages)).toBe("3g");
    expect(formatRelative(ago(14 * 86_400), now, en)).toBe("2w");
    expect(formatRelative(ago(14 * 86_400), now, itMessages)).toBe("2sett");
  });

  it("says now for the last minute", () => {
    expect(formatAgo(ago(10), now, en)).toBe("now");
    expect(formatAgo(ago(10), now, itMessages)).toBe("adesso");
  });
});
