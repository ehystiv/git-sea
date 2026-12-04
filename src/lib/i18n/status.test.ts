import { describe, expect, it } from "vitest";
import { LANGUAGES } from "./languages";
import { compare } from "./translation";

/**
 * How much of each language is translated: `pnpm i18n:status` prints it, with the texts each
 * language still leaves out. Never fails: a missing text shows in English.
 */
describe("translation status", () => {
  for (const language of LANGUAGES) {
    const { missing, total } = compare(language.messages);
    const done = total - missing.length;
    it(`${language.code} (${language.name}): ${done} of ${total} texts translated (${Math.floor((done / total) * 100)}%)`, () => {
      if (missing.length > 0) console.log(`${language.code}: texts still in English\n${missing.map((path) => `  ${path.replace(/:(fn|text)$/, "")}`).join("\n")}`);
      expect(done).toBeLessThanOrEqual(total);
    });
  }
});
