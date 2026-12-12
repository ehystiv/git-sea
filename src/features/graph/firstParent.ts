import type { GraphRow } from "../../lib/bindings";
import { GraphIndex } from "./GraphIndex";
import { LaneLayout } from "./lanes";

/**
 * The first-parent projection of a history, like `git log --first-parent`: only the chain of
 * first parents from HEAD (from the newest commit when HEAD is not loaded), with a layout of its own.
 *
 * Every other commit reachable from the chain was brought in by one merge of the chain: the
 * oldest one that reaches it. Those commits stay hidden behind their merge (`folded` counts them,
 * `aliases` sends them to the merge) until the merge is in `expanded`; then they are shown with
 * their own lanes, and `openRuns` names the merge for each of them so a click can fold it again.
 * Commits the chain does not reach (branches not merged into it) are not shown at all.
 */
export function firstParentIndex(base: GraphIndex, expanded: ReadonlySet<string>): GraphIndex {
  const count = base.length;
  const out = new GraphIndex();
  out.refs = base.refs;
  if (count === 0) return out;

  const head = [...base.refs.values()].flat().find((label) => label.kind === "Head");
  const start = (head ? base.indexOf(head.commit) : null) ?? 0;

  const onChain = new Uint8Array(count);
  const chain: number[] = [];
  for (let at: number | null = start; at !== null && onChain[at] === 0; at = base.parentIndex(at)) {
    onChain[at] = 1;
    chain.push(at);
  }

  /** Index of the merge that brought each commit in, -1 for chain commits and unreachable ones. */
  const owner = new Int32Array(count).fill(-1);
  const brought = new Map<number, number>();
  for (let k = chain.length - 1; k >= 0; k--) {
    const merge = chain[k] ?? 0;
    const stack: number[] = [];
    const pushParents = (at: number) => {
      const parents = base.commits[at]?.parents ?? [];
      for (let p = at === merge ? 1 : 0; p < parents.length; p++) {
        const parent = base.indexOf(parents[p] ?? "");
        if (parent !== null && onChain[parent] === 0 && owner[parent] === -1) {
          owner[parent] = merge;
          stack.push(parent);
        }
      }
    };
    pushParents(merge);
    let size = 0;
    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      size++;
      pushParents(at);
    }
    if (size > 0) brought.set(merge, size);
  }

  const visible = (at: number) => onChain[at] === 1 || ((owner[at] ?? -1) >= 0 && expanded.has(base.commits[owner[at] ?? 0]?.id ?? ""));

  const layout = new LaneLayout();
  const hidden: Array<[string, number]> = [];
  const commits = [];
  const rows: GraphRow[] = [];
  for (let i = 0; i < count; i++) {
    const commit = base.commits[i];
    if (!commit) continue;
    const mergeAt = owner[i] ?? -1;
    if (!visible(i)) {
      if (mergeAt >= 0) hidden.push([commit.id, mergeAt]);
      continue;
    }
    const parents = commit.parents.filter((id, p) => {
      const at = base.indexOf(id);
      // The chain goes on past the commits loaded so far.
      if (at === null) return p === 0 && onChain[i] === 1;
      return visible(at);
    });
    const size = brought.get(i);
    if (size !== undefined) {
      if (expanded.has(commit.id)) out.openRuns.set(commit.id, commit.id);
      else out.folded.set(commit.id, size);
    }
    if (mergeAt >= 0) out.openRuns.set(commit.id, base.commits[mergeAt]?.id ?? commit.id);
    commits.push(commit);
    rows.push(layout.push(commit.id, parents));
  }
  out.appendChunk(commits, rows);

  for (const [id, mergeAt] of hidden) {
    const column = out.indexOf(base.commits[mergeAt]?.id ?? "");
    if (column !== null) out.aliases.set(id, column);
  }
  return out;
}
