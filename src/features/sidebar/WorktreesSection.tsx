import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { commands, type WorktreeEntry } from "../../lib/bindings";
import { CommandError } from "../../lib/errors";
import { useT } from "../../lib/i18n";
import { checkedOut, filterWorktrees, folderName, worktreeTitle } from "./worktrees";
import styles from "./Sidebar.module.css";

const icon = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
// A folder with a branch inside: a working copy.
const FOLDER = "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M10 11v5 M14 11a2 2 0 0 1-4 2";
const LOCK = "M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3";

/** The repository's other worktrees; refreshed with the refs (see RepoView). */
export function useWorktrees(sessionId: string) {
  return useQuery<WorktreeEntry[], CommandError>({
    queryKey: ["worktrees", sessionId],
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const result = await commands.listWorktrees(sessionId);
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

interface WorktreesSectionProps {
  sessionId: string;
  /** The sidebar's filter text. */
  filter: string;
  /** Opens a worktree in a new tab. */
  onOpenRepo?: (path: string) => void;
}

/** "Worktrees" group of the sidebar: the other working copies of the repository; absent when there are none. */
export function WorktreesSection({ sessionId, filter, onOpenRepo }: WorktreesSectionProps) {
  const m = useT();
  const [open, setOpen] = useState(true);
  const worktrees = useWorktrees(sessionId);
  const entries = filterWorktrees(worktrees.data ?? [], filter);
  if (entries.length === 0) return null;

  return (
    <section className={styles.group}>
      <h3>
        <button type="button" className={styles.heading} aria-expanded={open} title={m.worktrees.hint} onClick={() => setOpen((o) => !o)}>
          <svg viewBox="0 0 24 24" width="11" height="11" {...icon} className={open ? undefined : styles.closed}>
            <path d="m6 9 6 6 6-6" />
          </svg>
          {m.worktrees.title}
          <span className={styles.count}>{entries.length}</span>
        </button>
      </h3>
      {open && (
        <ul>
          {entries.map((entry) => (
            <li key={entry.path} className={styles.row}>
              <button
                type="button"
                className={`${styles.item} ${entry.missing ? styles.ghost : ""}`}
                disabled={entry.missing || !onOpenRepo}
                title={worktreeTitle(entry, m)}
                onClick={() => onOpenRepo?.(entry.path)}
              >
                <svg viewBox="0 0 24 24" width="12" height="12" {...icon} className={styles.glyph}>
                  <path d={entry.locked ? LOCK : FOLDER} />
                </svg>
                <span className={styles.label}>{folderName(entry.path)}</span>
                <span className={styles.checkout}>{checkedOut(entry, m)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
