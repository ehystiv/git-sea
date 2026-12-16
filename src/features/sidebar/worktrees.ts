import type { WorktreeEntry } from "../../lib/bindings";
import { shortHash } from "../../lib/format";
import { t, type Messages } from "../../lib/i18n";

/** The last folder of a path, with `/` or `\` separators; the path itself when it has none. */
export function folderName(path: string): string {
  const parts = path.split(/[\\/]+/).filter((p) => p !== "");
  return parts[parts.length - 1] ?? path;
}

/** What a worktree has checked out: its branch, the short hash of a detached HEAD, or why neither. */
export function checkedOut(entry: WorktreeEntry, m: Messages = t()): string {
  if (entry.bare) return m.worktrees.bare;
  if (entry.branch !== null) return entry.branch;
  if (entry.head !== null) return shortHash(entry.head);
  return m.worktrees.noCommit;
}

/** The tooltip of a worktree: its full path, what it has checked out and its state. */
export function worktreeTitle(entry: WorktreeEntry, m: Messages = t()): string {
  const lines = [entry.path, entry.branch === null && entry.head !== null && !entry.bare ? m.worktrees.detached(shortHash(entry.head)) : checkedOut(entry, m)];
  if (entry.main) lines.push(m.worktrees.main);
  if (entry.locked) lines.push(m.worktrees.locked);
  if (entry.missing) lines.push(m.worktrees.missing);
  else lines.push(m.worktrees.open);
  return lines.join("\n");
}

/** The worktrees whose folder, path or branch contains `filter` (case-insensitive). */
export function filterWorktrees(entries: readonly WorktreeEntry[], filter: string): WorktreeEntry[] {
  const needle = filter.trim().toLowerCase();
  if (needle === "") return [...entries];
  return entries.filter((e) => e.path.toLowerCase().includes(needle) || (e.branch?.toLowerCase().includes(needle) ?? false));
}
