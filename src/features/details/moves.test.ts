import { describe, expect, it } from "vitest";
import type { DiffLine, FileMoves } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { it as italian } from "../../lib/i18n/it";
import { moveLabel, moveMarks, moveOf } from "./moves";

const moves: FileMoves[] = [
  {
    path: "lib.rs",
    removed: [
      { no: 1, otherPath: "lib.rs", otherNo: 8, blockStart: true },
      { no: 13, otherPath: "util.rs", otherNo: 2, blockStart: true },
    ],
    added: [{ no: 8, otherPath: "lib.rs", otherNo: 1, blockStart: true }],
  },
];

const line = (kind: DiffLine["kind"], oldNo: number | null, newNo: number | null): DiffLine => ({ kind, oldNo, newNo, text: "x" });

describe("moveMarks and moveOf", () => {
  it("has nothing for a file without moves", () => {
    expect(moveMarks(moves, "other.rs")).toBeNull();
    expect(moveMarks(undefined, "lib.rs")).toBeNull();
    expect(moveOf(line("Del", 1, null), null)).toBeUndefined();
  });

  it("finds removed lines by old number and added lines by new number", () => {
    const marks = moveMarks(moves, "lib.rs");
    expect(moveOf(line("Del", 13, null), marks)?.otherPath).toBe("util.rs");
    expect(moveOf(line("Add", null, 8), marks)?.otherNo).toBe(1);
    // Line 8 of the old file was not moved, and context lines never are.
    expect(moveOf(line("Del", 8, null), marks)).toBeUndefined();
    expect(moveOf(line("Context", 1, 1), marks)).toBeUndefined();
  });
});

describe("moveLabel", () => {
  const [inFile, toOther] = moves[0]?.removed ?? [];

  it("names the other file only when the block left the file", () => {
    if (!inFile || !toOther) throw new Error("fixture");
    expect(moveLabel("Del", inFile, "lib.rs", en)).toBe("Moved to line 8");
    expect(moveLabel("Del", toOther, "lib.rs", en)).toBe("Moved to util.rs, line 2");
    expect(moveLabel("Add", inFile, "lib.rs", en)).toBe("Moved from line 8");
  });

  it("is translated", () => {
    if (!toOther) throw new Error("fixture");
    expect(moveLabel("Del", toOther, "lib.rs", italian)).toBe("Spostata in util.rs, riga 2");
    expect(moveLabel("Add", toOther, "lib.rs", italian)).toBe("Spostata da util.rs, riga 2");
  });
});
