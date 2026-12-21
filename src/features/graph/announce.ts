import type { RefLabel } from "../../lib/bindings";
import { formatDateTime, shortHash } from "../../lib/format";
import { t, type Messages } from "../../lib/i18n";
import type { GraphIndex } from "./GraphIndex";

/**
 * What a screen reader says about the commit at `at` in a canvas view, one fact per line: its
 * summary, hash, author and date, refs, parents and loaded children, and in the compressed and
 * first-parent views the commits its node stands for. Null when there is no such commit.
 */
export function announceCommit(
  index: GraphIndex,
  at: number,
  formatDate: (unixSeconds: number) => string = formatDateTime,
  m: Messages = t(),
): string[] | null {
  const commit = index.commits[at];
  if (!commit) return null;
  const lines = [commit.summary, m.a11y.hash(shortHash(commit.id))];
  lines.push(commit.time === null ? m.a11y.by(commit.author) : m.a11y.byOn(commit.author, formatDate(commit.time)));
  if (commit.coAuthors && commit.coAuthors.length > 0) lines.push(m.a11y.coAuthors(commit.coAuthors.join(", ")));
  for (const label of index.refs.get(commit.id) ?? []) lines.push(refLine(label, m));
  const group = index.groups.get(at);
  if (group) lines.push(m.a11y.group(group.count));
  const folded = index.folded.get(commit.id);
  if (folded !== undefined) lines.push(m.a11y.folded(folded));
  lines.push(commit.parents.length === 0 ? m.a11y.root : m.a11y.parents(commit.parents.length));
  lines.push(m.a11y.children(index.children(at).length));
  return lines;
}

function refLine(label: RefLabel, m: Messages): string {
  switch (label.kind) {
    // A detached HEAD comes as a Head label named "HEAD".
    case "Head":
      return label.name === "HEAD" ? m.a11y.detached : m.a11y.head(label.name);
    case "Branch":
      return m.a11y.branch(label.name);
    case "Remote":
      return m.a11y.remote(label.name);
    case "Tag":
      return m.a11y.tag(label.name);
  }
}
