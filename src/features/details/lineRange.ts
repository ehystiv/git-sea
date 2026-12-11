import type { FileDiff } from "../../lib/bindings";

/** A range of lines of a file, counted from 1, both ends included. */
export interface LineRange {
  start: number;
  end: number;
}

/**
 * The lines a text selection covers, from the 0-based lines where it starts and ends. A selection
 * that ends at the very start of a line (as a triple click or a drag to the next line leaves it)
 * does not take that line.
 */
export function selectedLines(startLine: number, endLine: number, endsAtLineStart: boolean): LineRange {
  const first = Math.min(startLine, endLine);
  let last = Math.max(startLine, endLine);
  if (endsAtLineStart && last > first) last -= 1;
  return { start: first + 1, end: last + 1 };
}

/** Lines added and removed in a diff. */
export function countChanges(diff: FileDiff): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const hunk of diff.hunks) {
    for (const line of hunk.lines) {
      if (line.kind === "Add") added++;
      else if (line.kind === "Del") removed++;
    }
  }
  return { added, removed };
}
