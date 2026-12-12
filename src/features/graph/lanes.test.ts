import { describe, expect, it } from "vitest";
import { LaneLayout } from "./lanes";

describe("LaneLayout", () => {
  it("keeps a linear history on one lane", () => {
    const layout = new LaneLayout();
    const rows = [layout.push("c2", ["c1"]), layout.push("c1", ["c0"]), layout.push("c0", [])];
    expect(rows.map((r) => r.lane)).toEqual([0, 0, 0]);
    expect(rows.map((r) => r.edges.map((e) => e.kind))).toEqual([["Out"], ["In", "Out"], ["In"]]);
  });

  it("opens a lane with a new colour for a merged branch and merges it back", () => {
    const layout = new LaneLayout();
    const merge = layout.push("m", ["a", "b"]);
    const b = layout.push("b", ["base"]);
    const a = layout.push("a", ["base"]);
    const root = layout.push("base", []);
    expect(merge.edges).toContainEqual({ fromLane: 0, toLane: 1, kind: "ForkOut", color: 1 });
    expect(b).toMatchObject({ lane: 1, color: 1 });
    expect(a.edges).toContainEqual({ fromLane: 1, toLane: 1, kind: "Through", color: 1 });
    expect(root.edges).toContainEqual({ fromLane: 1, toLane: 0, kind: "MergeIn", color: 1 });
    expect(root.lane).toBe(0);
  });

  it("reuses a free lane in the middle for the next branch tip", () => {
    const layout = new LaneLayout();
    layout.push("x", ["x0"]);
    layout.push("y", ["y0"]);
    layout.push("z", ["z0"]);
    layout.push("y0", []);
    expect(layout.push("w", ["w0"]).lane).toBe(1);
  });
});
