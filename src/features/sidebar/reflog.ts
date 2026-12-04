import type { ReflogEntry } from "../../lib/bindings";
import { formatAgo, shortHash } from "../../lib/format";
import { t, type Messages } from "../../lib/i18n";

/** The entries to list: every one, or only the ghosts. */
export function visibleEntries(entries: readonly ReflogEntry[], ghostsOnly: boolean): ReflogEntry[] {
  return ghostsOnly ? entries.filter((e) => e.ghost) : [...entries];
}

/** How many different commits are ghosts; several entries can point at the same one. */
export function ghostCount(entries: readonly ReflogEntry[]): number {
  return new Set(entries.filter((e) => e.ghost).map((e) => e.id)).size;
}

/** The row's text: the commit's subject, or its short hash when gc deleted it. */
export function entryLabel(entry: ReflogEntry): string {
  return entry.commit?.summary ?? shortHash(entry.id);
}

/**
 * The tooltip: `HEAD@{n}`, what git did and when, then why the row is greyed out, if it is.
 * `loaded` tells whether the commit is in the graph.
 */
export function entryTitle(entry: ReflogEntry, loaded: boolean, nowMs: number = Date.now(), m: Messages = t()): string {
  const what = entry.message ? `${entry.action}: ${entry.message}` : entry.action;
  const lines = [`HEAD@{${entry.index}} · ${formatAgo(entry.time ?? 0, nowMs, m)}`, what];
  if (entry.commit === null) lines.push(m.reflog.pruned);
  else if (entry.ghost) lines.push(m.reflog.ghost);
  else if (!loaded) lines.push(m.reflog.notLoaded);
  return lines.join("\n");
}
