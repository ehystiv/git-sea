import type { RefFilter } from "../../lib/bindings";
import { t, type Messages } from "../../lib/i18n";
import { describeFilter } from "../sidebar/refFilter";

/** A search and a branch filter, saved together so they can be applied again in one go. */
export interface SavedSearch {
  /** The search text, spaces collapsed; empty for a branch filter alone. */
  search: string;
  /** The refs the graph is limited to, or null for every branch. */
  filter: RefFilter[] | null;
}

/** Saved searches per repository (by normalized path), the latest saved first. */
export type SavedSearches = Readonly<Record<string, readonly SavedSearch[]>>;

/** Saved searches kept per repository; the oldest go first. */
export const MAX_SAVED = 30;

const NONE: readonly SavedSearch[] = [];

export function savedOf(all: SavedSearches, repo: string): readonly SavedSearch[] {
  return all[repo] ?? NONE;
}

/** The current search and filter as something to save, or null when there is nothing to save. */
export function currentSearch(search: string, filter: readonly RefFilter[] | null): SavedSearch | null {
  const text = search.trim().replace(/\s+/g, " ");
  const refs = filter && filter.length > 0 ? filter.map((f) => ({ kind: f.kind, name: f.name })) : null;
  return text === "" && refs === null ? null : { search: text, filter: refs };
}

/** Equal for the same search and the same refs, whatever their order. */
export function savedKey(saved: SavedSearch): string {
  const refs = (saved.filter ?? []).map((f) => `${f.kind}:${f.name}`).sort();
  return JSON.stringify([saved.search, refs]);
}

export function isSaved(list: readonly SavedSearch[], saved: SavedSearch | null): boolean {
  if (saved === null) return false;
  const key = savedKey(saved);
  return list.some((s) => savedKey(s) === key);
}

function withList(all: SavedSearches, repo: string, list: readonly SavedSearch[]): SavedSearches {
  const rest: Record<string, readonly SavedSearch[]> = { ...all };
  delete rest[repo];
  return list.length > 0 ? { ...rest, [repo]: list } : rest;
}

/** Saves the search at the front of the repository's list, or forgets it if it is there already. */
export function toggleSaved(all: SavedSearches, repo: string, saved: SavedSearch): SavedSearches {
  const key = savedKey(saved);
  const list = savedOf(all, repo);
  const next = list.some((s) => savedKey(s) === key) ? list.filter((s) => savedKey(s) !== key) : [saved, ...list].slice(0, MAX_SAVED);
  return withList(all, repo, next);
}

export function removeSaved(all: SavedSearches, repo: string, saved: SavedSearch): SavedSearches {
  const key = savedKey(saved);
  return withList(
    all,
    repo,
    savedOf(all, repo).filter((s) => savedKey(s) !== key),
  );
}

/** How a saved search reads in the sidebar and the palette: the text, then the branches. */
export function describeSaved(saved: SavedSearch, m: Messages = t()): { label: string; detail: string | null } {
  const branches = saved.filter ? m.saved.only(describeFilter(saved.filter, m)) : null;
  if (saved.search === "") return { label: branches ?? "", detail: null };
  return { label: saved.search, detail: branches };
}

/** The saved searches whose text or branches contain `filter` (case-insensitive). */
export function filterSaved(list: readonly SavedSearch[], filter: string): readonly SavedSearch[] {
  const needle = filter.trim().toLowerCase();
  if (needle === "") return list;
  return list.filter((s) => s.search.toLowerCase().includes(needle) || (s.filter ?? []).some((f) => f.name.toLowerCase().includes(needle)));
}
