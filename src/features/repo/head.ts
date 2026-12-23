import type { HeadInfo, RefLabel } from "../../lib/bindings";

/**
 * Where HEAD is now, from the refs last loaded: `opened` is where it was when the tab opened, and
 * stays right only until a checkout or a commit.
 */
export function currentHead(head: RefLabel | null, opened: HeadInfo): HeadInfo {
  if (head === null) return opened;
  // A detached HEAD is labelled "HEAD", which git does not take as a branch name.
  return head.name === "HEAD" ? { kind: "Detached", commit: head.commit } : { kind: "Branch", name: head.name, commit: head.commit };
}

/** The commit HEAD points to, or null for a repository without commits. */
export function headCommitId(head: HeadInfo): string | null {
  return head.kind === "Unborn" ? null : head.commit;
}
