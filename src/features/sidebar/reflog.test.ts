import { describe, expect, it } from "vitest";
import type { ReflogEntry } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { entryLabel, entryTitle, ghostCount, visibleEntries } from "./reflog";

const NOW = 1_700_000_000_000;

function entry(index: number, id: string, ghost: boolean, summary: string | null = `subject ${id}`): ReflogEntry {
  return {
    index,
    action: "commit",
    message: "work",
    time: NOW / 1000 - 3600,
    previous: null,
    id: id.padEnd(40, "0"),
    ghost,
    commit: summary === null ? null : { id: id.padEnd(40, "0"), summary, author: "A", time: 0, parents: [] },
  };
}

describe("reflog", () => {
  const entries = [entry(0, "a", false), entry(1, "b", true), entry(2, "c", true), entry(3, "b", true)];

  it("keeps every entry or only the ghosts", () => {
    expect(visibleEntries(entries, false)).toHaveLength(4);
    expect(visibleEntries(entries, true).map((e) => e.index)).toEqual([1, 2, 3]);
  });

  it("counts each ghost commit once", () => {
    expect(ghostCount(entries)).toBe(2);
  });

  it("names a deleted commit by its short hash", () => {
    expect(entryLabel(entry(0, "abc", true, null))).toBe("abc0000");
    expect(entryLabel(entry(0, "abc", false))).toBe("subject abc");
  });

  it("says why a row is greyed out", () => {
    expect(entryTitle(entry(4, "a", false), true, NOW, en)).toBe("HEAD@{4} · 1 hour ago\ncommit: work");
    expect(entryTitle(entry(4, "a", true), true, NOW, en)).toContain(en.reflog.ghost);
    expect(entryTitle(entry(4, "a", true, null), false, NOW, en)).toContain(en.reflog.pruned);
    expect(entryTitle(entry(4, "a", false), false, NOW, en)).toContain(en.reflog.notLoaded);
  });
});
