import type { CommitSummary, PullRequestsReport, RefLabel } from "../../lib/bindings";
import { shortHash } from "../../lib/format";
import { t, type Messages } from "../../lib/i18n";
import { parseConventional } from "../commits/conventional";
import { ONLY_A } from "../graph/range";
import type { GraphIndex } from "../graph/GraphIndex";
import { pullLabel } from "../pulls/pulls";

/** One line of the notes: a commit, with its Conventional Commits prefix taken apart. */
export interface NoteEntry {
  commit: CommitSummary;
  scope: string | null;
  /** The subject without its prefix; the whole subject for commits that have none. */
  description: string;
  breaking: boolean;
}

/** The commits of one Conventional Commits type; `type` is null for subjects without a prefix. */
export interface NoteSection {
  type: string | null;
  entries: NoteEntry[];
}

/** A pull or merge request that the range brings. */
export interface NotePull {
  number: number;
  title: string;
  url: string | null;
  /** The commit that brought it in. */
  commit: string;
}

export interface ReleaseNotes {
  /** Commits counted: merges are left out, as they repeat what they bring. */
  commits: number;
  /** Known types first, in the order of `TYPE_ORDER`, then the others by name, then no type. */
  sections: NoteSection[];
  /** The entries marked with `!`, also listed in their own section. */
  breaking: NoteEntry[];
  /** Authors and co-authors, most commits first, then by name. */
  authors: Array<{ name: string; commits: number }>;
  /** Newest first, as the history is walked. */
  pulls: NotePull[];
}

/** The order of the sections, as most changelogs write them. */
export const TYPE_ORDER = ["feat", "fix", "perf", "refactor", "docs", "style", "test", "build", "ci", "chore", "revert"];

/**
 * The commits reachable from `a` and not from `b`, from a `divergence(index, a, b)`: what a
 * release `a` brings since `b`. Newest first, in the order of the index.
 */
export function commitsOnlyIn(index: GraphIndex, flags: Uint8Array): CommitSummary[] {
  const commits: CommitSummary[] = [];
  flags.forEach((flag, column) => {
    const commit = flag === ONLY_A ? index.commits[column] : undefined;
    if (commit) commits.push(commit);
  });
  return commits;
}

/** `Merge pull request #12 from owner/branch`: GitHub's merge commit. GitLab names the request only in the body. */
const MERGE_PULL = /^Merge pull request #(\d+) from (\S+)/;
/** `feat: something (#12)`: GitHub's squash and merge. */
const SQUASH_PULL = /\s*\(#(\d+)\)$/;

/** The request number a subject names, and a title for it when the service gives none. */
export function pullOfSubject(summary: string): { number: number; title: string } | null {
  const merge = MERGE_PULL.exec(summary);
  if (merge) return { number: Number(merge[1]), title: merge[2] ?? "" };
  const squash = SQUASH_PULL.exec(summary);
  if (squash) return { number: Number(squash[1]), title: summary.slice(0, squash.index) };
  return null;
}

/** Groups `commits` (newest first) as release notes; `report` gives the titles and links of the requests. */
export function releaseNotes(commits: readonly CommitSummary[], report: PullRequestsReport | null = null): ReleaseNotes {
  const sections = new Map<string | null, NoteEntry[]>();
  const breaking: NoteEntry[] = [];
  const authors = new Map<string, number>();
  const pulls = new Map<number, NotePull>();
  const byCommit = new Map<string, PullRequestsReport["pulls"][number]>();
  for (const pull of report?.pulls ?? []) {
    if (pull.state === "Merged" && pull.mergeCommit) byCommit.set(pull.mergeCommit, pull);
  }
  let count = 0;

  for (const commit of commits) {
    const known = byCommit.get(commit.id);
    const named = pullOfSubject(commit.summary);
    // GitLab's merge requests have no number in the subject: only the report finds them.
    const number = known?.number ?? named?.number;
    if (number !== undefined && !pulls.has(number)) {
      pulls.set(number, { number, title: known?.title ?? named?.title ?? commit.summary, url: known?.url ?? null, commit: commit.id });
    }
    if (commit.parents.length > 1) continue;
    count++;
    for (const name of [commit.author, ...(commit.coAuthors ?? [])]) authors.set(name, (authors.get(name) ?? 0) + 1);
    const parts = parseConventional(commit.summary);
    const description = parts ? parts.description : commit.summary;
    // The request is listed apart: its number would only repeat at the end of the line.
    const entry: NoteEntry = {
      commit,
      scope: parts?.scope ?? null,
      description: description.replace(SQUASH_PULL, ""),
      breaking: parts?.breaking ?? false,
    };
    const type = parts?.type ?? null;
    sections.set(type, [...(sections.get(type) ?? []), entry]);
    if (entry.breaking) breaking.push(entry);
  }

  const rank = (type: string | null) => (type === null ? TYPE_ORDER.length + 1 : TYPE_ORDER.includes(type) ? TYPE_ORDER.indexOf(type) : TYPE_ORDER.length);
  return {
    commits: count,
    sections: [...sections]
      .map(([type, entries]) => ({ type, entries }))
      .sort((a, b) => rank(a.type) - rank(b.type) || (a.type ?? "").localeCompare(b.type ?? "")),
    breaking,
    authors: [...authors].map(([name, n]) => ({ name, commits: n })).sort((a, b) => b.commits - a.commits || a.name.localeCompare(b.name)),
    pulls: [...pulls.values()],
  };
}

/** The heading of a section: the name of a known type, the type as written otherwise. */
export function sectionTitle(type: string | null, m: Messages = t()): string {
  if (type === null) return m.releaseNotes.other;
  const names: Record<string, string> = m.releaseNotes.types;
  return Object.prototype.hasOwnProperty.call(names, type) ? (names[type] ?? type) : type;
}

/** The notes as Markdown, for a release page or a changelog. */
export function releaseNotesMarkdown(notes: ReleaseNotes, title: string, provider: PullRequestsReport["provider"] = null, m: Messages = t()): string {
  const line = (entry: NoteEntry) => `- ${entry.scope ? `**${entry.scope}:** ` : ""}${entry.description} (${shortHash(entry.commit.id)})`;
  const out = [`## ${title}`, ""];
  if (notes.breaking.length > 0) out.push(`### ${m.releaseNotes.breaking}`, "", ...notes.breaking.map(line), "");
  for (const section of notes.sections) out.push(`### ${sectionTitle(section.type, m)}`, "", ...section.entries.map(line), "");
  if (notes.pulls.length > 0) {
    out.push(`### ${m.releaseNotes.pulls}`, "");
    for (const pull of notes.pulls) {
      const label = pullLabel(provider, pull.number);
      out.push(`- ${pull.url ? `[${label}](${pull.url})` : label} ${pull.title}`);
    }
    out.push("");
  }
  if (notes.authors.length > 0) out.push(`### ${m.releaseNotes.authors}`, "", ...notes.authors.map((a) => `- ${a.name} (${a.commits})`), "");
  return out.join("\n").trimEnd() + "\n";
}

const NAME_ORDER: readonly RefLabel["kind"][] = ["Tag", "Branch", "Head", "Remote"];

/** The name a commit is best known by in a release heading: a tag, else a branch; null without refs. */
export function refName(labels: readonly RefLabel[]): { name: string; tag: boolean } | null {
  for (const kind of NAME_ORDER) {
    const names = labels.filter((l) => l.kind === kind).map((l) => l.name);
    // The highest version first: `v1.2.0` rather than `v1.2`.
    const name = names.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    if (name !== undefined) return { name, tag: kind === "Tag" };
  }
  return null;
}
