import type { CiRun, FetchedBranch, FetchState, RefLabel } from "../../lib/bindings";
import { t, type Messages } from "../../lib/i18n";

/** What a system notification says. */
export interface Notice {
  title: string;
  body: string;
}

/**
 * The notice for a fetch that brought commits to the upstreams of local branches, or null.
 * `seenSuccessMs` is when the last fetch already looked at ended: the same fetch never notifies
 * twice, and the state found when the tab opens (`undefined`) only sets where to start from.
 */
export function fetchNotice(
  state: FetchState,
  seenSuccessMs: number | null | undefined,
  repoName: string,
  m: Messages = t(),
): Notice | null {
  if (seenSuccessMs === undefined || state.lastSuccessMs === null || state.lastSuccessMs === seenSuccessMs) return null;
  return branchesNotice(state.newCommits, repoName, m);
}

function branchesNotice(branches: FetchedBranch[], repoName: string, m: Messages): Notice | null {
  if (branches.length === 0) return null;
  const lines = branches.map((b) => m.notifications.newCommits(b.commits, b.upstream));
  return { title: repoName, body: lines.join("\n") };
}

/** The local branch HEAD is on, from the graph's labels; null when HEAD is detached. */
export function headBranch(labels: Iterable<RefLabel>): string | null {
  for (const label of labels) if (label.kind === "Head" && label.name !== "HEAD") return label.name;
  return null;
}

/** Tells one run from another: the services give no id common to all of them. */
function runKey(run: CiRun): string {
  return [run.provider, run.workflow, run.path ?? "", run.commit, run.created ?? ""].join("\u0000");
}

/** The keys of the failed runs in `runs`, to compare with the next report. */
export function failedRunKeys(runs: CiRun[]): Set<string> {
  return new Set(runs.filter((r) => r.status === "Failure").map(runKey));
}

/**
 * The runs on `branch` that have failed since `seenFailed` (the failed runs of the previous
 * report). The first report (`seenFailed` null) only sets where to start from.
 */
export function newFailures(runs: CiRun[], seenFailed: Set<string> | null, branch: string | null): CiRun[] {
  if (seenFailed === null || branch === null) return [];
  return runs.filter((r) => r.status === "Failure" && r.branch === branch && !seenFailed.has(runKey(r)));
}

/** The notice for runs that failed on `branch`, or null. A workflow is named once. */
export function ciNotice(failures: CiRun[], branch: string, repoName: string, m: Messages = t()): Notice | null {
  if (failures.length === 0) return null;
  const workflows = [...new Set(failures.map((r) => r.workflow))];
  return { title: repoName, body: workflows.map((w) => m.notifications.ciFailed(w, branch)).join("\n") };
}
