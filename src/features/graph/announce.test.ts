import { describe, expect, it } from "vitest";
import { en } from "../../lib/i18n/en";
import { it as itMessages } from "../../lib/i18n/it";
import { announceCommit } from "./announce";
import { fakeIndex } from "./testData";

const date = (seconds: number) => `t${seconds}`;

describe("announceCommit", () => {
  it("reads a merge with its refs, author and children", () => {
    const index = fakeIndex([
      { id: "c3".padEnd(40, "0"), parents: ["c2".padEnd(40, "0")], summary: "fix: typo" },
      { id: "c2".padEnd(40, "0"), parents: ["c1".padEnd(40, "0"), "b1".padEnd(40, "0")], summary: "Merge feature", author: "Ann", time: 100 },
      { id: "b1".padEnd(40, "0"), parents: ["c1".padEnd(40, "0")] },
      { id: "c1".padEnd(40, "0"), summary: "init", time: null },
    ]);
    const merge = "c2".padEnd(40, "0");
    index.setRefs([
      { commit: merge, name: "main", kind: "Head" },
      { commit: merge, name: "origin/main", kind: "Remote" },
      { commit: merge, name: "v1.0", kind: "Tag" },
    ]);
    expect(announceCommit(index, 1, date, en)).toEqual([
      "Merge feature",
      "Commit c200000",
      "By Ann, t100",
      "Current branch main",
      "Remote branch origin/main",
      "Tag v1.0",
      "Merge of 2 parents",
      "1 child",
    ]);
  });

  it("reads the root commit without a date and with co-authors", () => {
    const index = fakeIndex([{ id: "a1", summary: "init", time: null }]);
    const root = index.commits[0];
    if (root) root.coAuthors = ["Bo", "Cy"];
    index.setRefs([{ commit: "a1", name: "HEAD", kind: "Head" }]);
    expect(announceCommit(index, 0, date, itMessages)).toEqual([
      "init",
      "Commit a1",
      "Di Test",
      "Con Bo, Cy",
      "HEAD staccato",
      "Primo commit, senza genitori",
      "Nessun figlio caricato",
    ]);
  });

  it("says how many commits a compressed node or a folded merge stands for", () => {
    const index = fakeIndex([{ id: "m", parents: ["a", "b"] }, { id: "a" }]);
    index.groups.set(1, { count: 4, oldestId: "z" });
    index.folded.set("m", 3);
    expect(announceCommit(index, 0, date, en)).toContain("Brought in 3 hidden commits");
    expect(announceCommit(index, 1, date, en)).toContain("Stands for 4 commits");
  });

  it("is null outside the index", () => {
    expect(announceCommit(fakeIndex([]), 0, date, en)).toBeNull();
  });
});
