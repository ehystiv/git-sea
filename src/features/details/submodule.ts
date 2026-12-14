import type { SubmoduleChange } from "../../lib/bindings";
import { formatCount, shortHash } from "../../lib/format";
import { t, type Messages } from "../../lib/i18n";

/** What a commit did to a submodule pointer, as far as the submodule's local repository tells. */
export type SubmoduleMove =
  | "added"
  | "removed"
  /** The new commit comes after the old one. */
  | "forward"
  /** The new commit is an ancestor of the old one. */
  | "back"
  /** Neither descends from the other: commits came in and others went out. */
  | "sideways"
  /** Same commit on both sides (the entry changed kind, or was moved). */
  | "same"
  /** Nobody cloned the submodule here: its commits can't be read. */
  | "notCloned"
  /** The submodule's repository lacks one of the two commits. */
  | "missing";

export function submoduleMove(change: SubmoduleChange): SubmoduleMove {
  if (change.newId === null) return "removed";
  if (change.oldId === null) return "added";
  if (change.oldId === change.newId) return "same";
  if (change.repoPath === null) return "notCloned";
  if (change.missing) return "missing";
  if (change.removed.length === 0) return "forward";
  if (change.added.length === 0) return "back";
  return "sideways";
}

/** One sentence on the change, for the top of the submodule view. */
export function submoduleNote(change: SubmoduleChange, m: Messages = t()): string {
  const s = m.submodule;
  const commits = (n: number) => s.commits(n, formatCount(n));
  const move = submoduleMove(change);
  switch (move) {
    case "added":
      return s.added(shortHash(change.newId ?? ""));
    case "removed":
      return s.removed(shortHash(change.oldId ?? ""));
    case "same":
      return s.same(shortHash(change.newId ?? ""));
    case "notCloned":
      return s.notCloned;
    case "missing":
      return s.missing;
    case "forward":
      return s.forward(commits(change.added.length));
    case "back":
      return s.back(commits(change.removed.length));
    case "sideways":
      return s.sideways(commits(change.added.length), commits(change.removed.length));
  }
}
