import { describe, expect, it } from "vitest";
import { firstParentIndex } from "./firstParent";
import { fakeIndex, type FakeCommit } from "./testData";

// Newest first. main: c0 <- m1 (merges t0) <- c1 <- m2 (merges s0 <- s1, forked from m1).
// f0 is a branch from c1 that was never merged.
const history: FakeCommit[] = [
  { id: "f0", parents: ["c1"] },
  { id: "m2", parents: ["c1", "s1"] },
  { id: "s1", parents: ["s0"] },
  { id: "c1", parents: ["m1"] },
  { id: "s0", parents: ["m1"] },
  { id: "m1", parents: ["c0", "t0"] },
  { id: "t0", parents: ["c0"] },
  { id: "c0", parents: [] },
];

function base() {
  const index = fakeIndex(history);
  index.setRefs([{ commit: "m2", name: "main", kind: "Head" }]);
  return index;
}

const ids = (index: ReturnType<typeof base>) => index.commits.map((c) => c.id);

describe("firstParentIndex", () => {
  it("keeps only the first-parent chain of HEAD", () => {
    const out = firstParentIndex(base(), new Set());
    expect(ids(out)).toEqual(["m2", "c1", "m1", "c0"]);
    expect(out.rows.map((r) => r.lane)).toEqual([0, 0, 0, 0]);
    expect(out.rows[0]?.edges.map((e) => e.kind)).toEqual(["Out"]);
    expect(out.rows[1]?.edges.map((e) => e.kind)).toEqual(["In", "Out"]);
    expect(out.rows[3]?.edges.map((e) => e.kind)).toEqual(["In"]);
  });

  it("counts the commits each merge brought in and sends them to it", () => {
    const out = firstParentIndex(base(), new Set());
    expect([...out.folded]).toEqual([
      ["m2", 2],
      ["m1", 1],
    ]);
    expect(out.indexOf("s1")).toBe(0);
    expect(out.indexOf("s0")).toBe(0);
    expect(out.indexOf("t0")).toBe(2);
    expect(out.indexOf("f0")).toBeNull();
    expect(out.refs.get("m2")?.[0]?.name).toBe("main");
  });

  it("opens a merge to show the commits it brought in, on lanes of their own", () => {
    const out = firstParentIndex(base(), new Set(["m2"]));
    expect(ids(out)).toEqual(["m2", "s1", "c1", "s0", "m1", "c0"]);
    expect(out.rows.map((r) => r.lane)).toEqual([0, 1, 0, 1, 0, 0]);
    expect(out.rows[0]?.edges.find((e) => e.kind === "ForkOut")).toMatchObject({ fromLane: 0, toLane: 1 });
    expect(out.rows[4]?.edges.find((e) => e.kind === "MergeIn")).toMatchObject({ fromLane: 1, toLane: 0 });
    expect(out.folded.has("m2")).toBe(false);
    expect(out.folded.get("m1")).toBe(1);
    expect(out.openRuns.get("s0")).toBe("m2");
    expect(out.openRuns.get("m2")).toBe("m2");
    expect(out.indexOf("t0")).toBe(4);
  });

  it("starts from the newest commit when HEAD is not loaded", () => {
    const out = firstParentIndex(fakeIndex(history), new Set());
    expect(ids(out)).toEqual(["f0", "c1", "m1", "c0"]);
  });

  it("keeps the chain open where the next chunk has not arrived yet", () => {
    const out = firstParentIndex(fakeIndex(history.slice(0, 4)), new Set());
    expect(ids(out)).toEqual(["f0", "c1"]);
    expect(out.rows[1]?.edges.map((e) => e.kind)).toEqual(["In", "Out"]);
  });

  it("is empty for an empty history", () => {
    expect(firstParentIndex(fakeIndex([]), new Set()).length).toBe(0);
  });
});
