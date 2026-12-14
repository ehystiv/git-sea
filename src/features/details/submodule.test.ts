import { describe, expect, it } from "vitest";
import type { SubmoduleChange, SubmoduleCommit } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { it as italian } from "../../lib/i18n/it";
import { submoduleMove, submoduleNote } from "./submodule";

const A = "a".repeat(40);
const B = "b".repeat(40);

function commit(n: number): SubmoduleCommit {
  return { id: String(n).repeat(40).slice(0, 40), summary: `c${n}`, author: "Ada", time: 1_700_000_000 + n };
}

function change(over: Partial<SubmoduleChange>): SubmoduleChange {
  return { path: "deps/lib", oldId: A, newId: B, repoPath: "/repo/deps/lib", missing: false, added: [], removed: [], truncated: false, ...over };
}

describe("submoduleMove", () => {
  it("tells an added and a removed submodule apart", () => {
    expect(submoduleMove(change({ oldId: null }))).toBe("added");
    expect(submoduleMove(change({ newId: null }))).toBe("removed");
    // Even when nobody cloned it: the pointer alone says it.
    expect(submoduleMove(change({ oldId: null, repoPath: null }))).toBe("added");
  });

  it("says when the commits can't be read", () => {
    expect(submoduleMove(change({ repoPath: null }))).toBe("notCloned");
    expect(submoduleMove(change({ missing: true }))).toBe("missing");
  });

  it("follows the direction of the move", () => {
    expect(submoduleMove(change({ added: [commit(1)] }))).toBe("forward");
    expect(submoduleMove(change({ removed: [commit(1)] }))).toBe("back");
    expect(submoduleMove(change({ added: [commit(1)], removed: [commit(2)] }))).toBe("sideways");
    expect(submoduleMove(change({ newId: A }))).toBe("same");
  });
});

describe("submoduleNote", () => {
  it("counts the commits in the reader's language", () => {
    expect(submoduleNote(change({ added: [commit(1), commit(2)] }), en)).toBe("Moved forward by 2 commits.");
    expect(submoduleNote(change({ removed: [commit(1)] }), en)).toBe("Moved back by 1 commit, now out of the submodule.");
    expect(submoduleNote(change({ added: [commit(1)], removed: [commit(2), commit(3)] }), italian)).toBe(
      "Spostato su un'altra linea della storia: 1 commit in entrata, 2 commit in uscita.",
    );
  });

  it("names the commit of an added or removed submodule", () => {
    expect(submoduleNote(change({ oldId: null }), en)).toBe(`Submodule added, at commit ${B.slice(0, 7)}.`);
    expect(submoduleNote(change({ newId: null }), italian)).toBe(`Sottomodulo rimosso; era al commit ${A.slice(0, 7)}.`);
  });
});
