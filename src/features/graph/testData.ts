import type { CommitSummary, GraphRow } from "../../lib/bindings";
import { GraphIndex } from "./GraphIndex";
import { LaneLayout } from "./lanes";

export interface FakeCommit {
  id: string;
  parents?: string[];
  lane?: number;
  summary?: string;
  author?: string;
  /** Unix seconds; defaults to 0. */
  time?: number | null;
}

/** An index built from newest-first fake commits; every row has the given lane and no edges. */
export function fakeIndex(commits: FakeCommit[]): GraphIndex {
  const index = new GraphIndex();
  const summaries: CommitSummary[] = commits.map((c) => ({
    id: c.id,
    summary: c.summary ?? c.id,
    author: c.author ?? "Test",
    time: c.time === undefined ? 0 : c.time,
    parents: c.parents ?? [],
  }));
  const rows: GraphRow[] = commits.map((c) => ({ lane: c.lane ?? 0, color: 0, edges: [] }));
  index.appendChunk(summaries, rows);
  return index;
}

/**
 * An index whose rows come from the same lane rules as the backend (`LaneLayout`), minus colours:
 * for tests that need real edges. Commits are newest first, as the walk sends them.
 */
export function laidOutIndex(commits: FakeCommit[]): GraphIndex {
  const layout = new LaneLayout();
  const rows: GraphRow[] = commits.map(({ id, parents = [] }) => {
    const row = layout.push(id, parents);
    return { lane: row.lane, color: 0, edges: row.edges.map((e) => ({ ...e, color: 0 })) };
  });
  const index = new GraphIndex();
  index.appendChunk(fakeIndex(commits).commits, rows);
  return index;
}
