import { describe, expect, it } from "vitest";
import type { FileDiff } from "../../lib/bindings";
import { countChanges, selectedLines } from "./lineRange";

describe("selectedLines", () => {
  it("counts lines from 1 and includes both ends", () => {
    expect(selectedLines(4, 9, false)).toEqual({ start: 5, end: 10 });
  });

  it("accepts a selection made backwards", () => {
    expect(selectedLines(9, 4, false)).toEqual({ start: 5, end: 10 });
  });

  it("leaves out the line where the selection ends at its start", () => {
    expect(selectedLines(4, 9, true)).toEqual({ start: 5, end: 9 });
  });

  it("keeps a single line even when the selection ends at its start", () => {
    expect(selectedLines(3, 3, true)).toEqual({ start: 4, end: 4 });
  });
});

describe("countChanges", () => {
  it("counts added and removed lines in every hunk", () => {
    const diff: FileDiff = {
      path: "a.ts",
      binary: false,
      tooLarge: false,
      truncated: false,
      lfs: null,
      images: null,
      hunks: [
        { oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: [
          { kind: "Del", oldNo: 1, newNo: null, text: "a" },
          { kind: "Add", oldNo: null, newNo: 1, text: "A" },
          { kind: "Context", oldNo: 2, newNo: 2, text: "b" },
        ] },
        { oldStart: 9, oldLines: 0, newStart: 9, newLines: 2, lines: [
          { kind: "Add", oldNo: null, newNo: 9, text: "c" },
          { kind: "Add", oldNo: null, newNo: 10, text: "d" },
        ] },
      ],
    };
    expect(countChanges(diff)).toEqual({ added: 3, removed: 1 });
  });
});
