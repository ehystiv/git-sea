import { queryOptions, useQuery } from "@tanstack/react-query";
import { commands, type CommitDetails, type CommitSignature, type FileBlame, type FileMoves, type FileChange, type FileDiff, type LineHistory, type SubmoduleChange } from "../../lib/bindings";
import { CommandError } from "../../lib/errors";
import type { LineRange } from "./lineRange";

// Commits never change, so what the backend says about one stays valid for the whole session.
const IMMUTABLE = { staleTime: Infinity, gcTime: 10 * 60_000, retry: false } as const;

/** The query behind `useCommitDetails`, also for reading a commit outside a component. */
export function commitDetailsQuery(sessionId: string, commitId: string | null, base: string | null = null) {
  return queryOptions<CommitDetails, CommandError>({
    queryKey: ["commit-details", sessionId, commitId, base],
    enabled: commitId !== null,
    ...IMMUTABLE,
    queryFn: async () => {
      const result = await commands.commitDetails(sessionId, commitId ?? "", base);
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

/** The commit and its changed files, against its first parent or against `base` when given. */
export function useCommitDetails(sessionId: string, commitId: string | null, base: string | null = null) {
  return useQuery(commitDetailsQuery(sessionId, commitId, base));
}

/** Whether the commit is signed, and whether the signature checks out (runs git and gpg). */
export function useCommitSignature(sessionId: string, commitId: string | null) {
  return useQuery<CommitSignature, CommandError>({
    queryKey: ["commit-signature", sessionId, commitId],
    enabled: commitId !== null,
    ...IMMUTABLE,
    queryFn: async () => {
      const result = await commands.commitSignature(sessionId, commitId ?? "");
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

export function useFileDiff(sessionId: string, commitId: string | null, file: FileChange | null, base: string | null = null) {
  return useQuery<FileDiff, CommandError>({
    queryKey: ["file-diff", sessionId, commitId, file?.path, file?.oldPath, base],
    enabled: commitId !== null && file !== null,
    ...IMMUTABLE,
    queryFn: async () => {
      const result = await commands.fileDiff(sessionId, commitId ?? "", file?.path ?? "", file?.oldPath ?? null, base);
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

/** The submodule's commits between the old and the new pointer of a submodule the commit changed. */
export function useSubmoduleChange(sessionId: string, commitId: string | null, file: FileChange | null, base: string | null = null) {
  return useQuery<SubmoduleChange, CommandError>({
    queryKey: ["submodule-change", sessionId, commitId, file?.path, file?.oldPath, base],
    enabled: commitId !== null && file !== null,
    // The submodule's repository can be fetched or cloned while the app runs: read it again then.
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const result = await commands.submoduleChange(sessionId, commitId ?? "", file?.path ?? "", file?.oldPath ?? null, base);
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

/** The lines that the commit moved instead of removing and adding them, in all its files. */
export function useMovedLines(sessionId: string, commitId: string | null, base: string | null = null) {
  return useQuery<FileMoves[], CommandError>({
    queryKey: ["moved-lines", sessionId, commitId, base],
    enabled: commitId !== null,
    ...IMMUTABLE,
    queryFn: async () => {
      const result = await commands.movedLines(sessionId, commitId ?? "", base);
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

/** For every line of `path` as it is in the commit, the commit that last changed it. */
export function useBlame(sessionId: string, commitId: string | null, path: string | null) {
  return useQuery<FileBlame, CommandError>({
    queryKey: ["blame", sessionId, commitId, path],
    enabled: commitId !== null && path !== null,
    ...IMMUTABLE,
    queryFn: async () => {
      const result = await commands.blameFile(sessionId, commitId ?? "", path ?? "");
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

/** The commits that changed lines `range.start..range.end` (from 1) of `path` as it is in the commit. */
export function useLineHistory(sessionId: string, commitId: string | null, path: string | null, range: LineRange | null) {
  return useQuery<LineHistory, CommandError>({
    queryKey: ["line-history", sessionId, commitId, path, range?.start, range?.end],
    enabled: commitId !== null && path !== null && range !== null,
    ...IMMUTABLE,
    queryFn: async () => {
      const result = await commands.lineHistory(sessionId, commitId ?? "", path ?? "", range?.start ?? 1, range?.end ?? 1);
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

/** The best common ancestor of two commits (`git merge-base`), or null when there is none. */
export function useMergeBase(sessionId: string, a: string | null, b: string | null) {
  return useQuery<string | null, CommandError>({
    queryKey: ["merge-base", sessionId, a, b],
    enabled: a !== null && b !== null,
    ...IMMUTABLE,
    queryFn: async () => {
      const result = await commands.mergeBase(sessionId, a ?? "", b ?? "");
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}
