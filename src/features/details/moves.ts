import type { DiffLine, FileMoves, MovedLine } from "../../lib/bindings";
import { t, type Messages } from "../../lib/i18n";

/** The moved lines of one file, by line number: old numbers for removed lines, new for added. */
export interface MoveMarks {
  removed: Map<number, MovedLine>;
  added: Map<number, MovedLine>;
}

/** The moved lines of `path` among the moves of a whole change, or null when it has none. */
export function moveMarks(moves: FileMoves[] | undefined, path: string): MoveMarks | null {
  const file = moves?.find((f) => f.path === path);
  if (!file) return null;
  return {
    removed: new Map(file.removed.map((l) => [l.no, l])),
    added: new Map(file.added.map((l) => [l.no, l])),
  };
}

/** Where a removed line went, or where an added line came from; undefined for other lines. */
export function moveOf(line: DiffLine, marks: MoveMarks | null): MovedLine | undefined {
  if (!marks) return undefined;
  if (line.kind === "Del" && line.oldNo !== null) return marks.removed.get(line.oldNo);
  if (line.kind === "Add" && line.newNo !== null) return marks.added.get(line.newNo);
  return undefined;
}

/** "Moved to line 12", or with the other file's path when the block left or came from another file. */
export function moveLabel(kind: DiffLine["kind"], move: MovedLine, path: string, m: Messages = t()): string {
  const other = move.otherPath === path ? null : move.otherPath;
  return kind === "Del" ? m.diff.movedTo(move.otherNo, other) : m.diff.movedFrom(move.otherNo, other);
}
