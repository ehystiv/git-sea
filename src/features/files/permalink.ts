import type { RepoWeb } from "../../lib/bindings";

/**
 * The web address of a file as it is in a commit, or of one of its lines (counted from 1).
 * Null when the hosting service's file pages are not known.
 */
export function filePermalink(web: RepoWeb | null, commitId: string, path: string, line?: number): string | null {
  if (!web?.fileUrl) return null;
  // Each part of the path is escaped on its own, so the slashes between them stay.
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  const url = `${web.fileUrl}${commitId}/${encoded}`;
  return line !== undefined && web.lineAnchor ? `${url}${web.lineAnchor}${line}` : url;
}
