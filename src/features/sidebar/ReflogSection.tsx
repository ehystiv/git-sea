import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { commands, type CommitSummary, type ReflogEntry } from "../../lib/bindings";
import { CommandError, describeError } from "../../lib/errors";
import { useT } from "../../lib/i18n";
import type { GraphIndex } from "../graph/GraphIndex";
import { entryLabel, entryTitle, ghostCount, visibleEntries } from "./reflog";
import styles from "./Sidebar.module.css";

const icon = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
// A small ghost: rounded head, wavy hem, two eyes.
const GHOST = "M5 21V10a7 7 0 0 1 14 0v11l-2.5-2-2.5 2-2-2-2 2-2.5-2z M9.5 10h.01 M14.5 10h.01";

/** The HEAD reflog; read only while the section is open. */
export function useReflog(sessionId: string, enabled: boolean) {
  return useQuery<ReflogEntry[], CommandError>({
    queryKey: ["reflog", sessionId],
    enabled,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const result = await commands.headReflog(sessionId);
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

interface ReflogSectionProps {
  sessionId: string;
  index: GraphIndex;
  selectedId: string | null;
  onSelectCommit: (id: string) => void;
  /** Shows a commit that is not in the graph (a ghost) in the details panel. */
  onShowGhost: (commit: CommitSummary) => void;
}

/** "Reflog" group of the sidebar: where HEAD has been, with the commits no ref reaches any more. */
export function ReflogSection({ sessionId, index, selectedId, onSelectCommit, onShowGhost }: ReflogSectionProps) {
  const m = useT();
  const [open, setOpen] = useState(false);
  const [ghostsOnly, setGhostsOnly] = useState(false);
  const reflog = useReflog(sessionId, open);
  const entries = reflog.data ?? [];
  const ghosts = ghostCount(entries);
  const shown = visibleEntries(entries, ghostsOnly);

  return (
    <section className={styles.group}>
      <h3>
        <button type="button" className={styles.heading} aria-expanded={open} title={m.reflog.hint} onClick={() => setOpen((o) => !o)}>
          <svg viewBox="0 0 24 24" width="11" height="11" {...icon} className={open ? undefined : styles.closed}>
            <path d="m6 9 6 6 6-6" />
          </svg>
          {m.reflog.title}
          {reflog.data && (
            <span className={styles.count} title={m.reflog.ghostCount(ghosts)}>
              {ghosts}
            </span>
          )}
        </button>
      </h3>
      {open && (
        <div>
          {reflog.isPending && <p className={styles.none}>{m.reflog.loading}</p>}
          {reflog.isError && <p className={styles.none}>{describeError(reflog.error, m)}</p>}
          {reflog.data && entries.length === 0 && <p className={styles.none}>{m.reflog.empty}</p>}
          {entries.length > 0 && (
            <div className={styles.cleanupHead}>
              <span>{m.reflog.ghostCount(ghosts)}</span>
              <button type="button" className={styles.cleanupCopy} aria-pressed={ghostsOnly} onClick={() => setGhostsOnly((g) => !g)}>
                {ghostsOnly ? m.reflog.all : m.reflog.ghostsOnly}
              </button>
            </div>
          )}
          {ghostsOnly && entries.length > 0 && shown.length === 0 && <p className={styles.none}>{m.reflog.noGhosts}</p>}
          <ul>
            {shown.map((entry) => {
              const at = index.indexOf(entry.id);
              const color = at === null ? null : index.rows[at]?.color;
              const commit = entry.commit;
              // A ghost is never in the graph; the details panel can still show it.
              const enabled = commit !== null && (entry.ghost || at !== null);
              return (
                <li key={entry.index} className={styles.row}>
                  <button
                    type="button"
                    className={`${styles.item} ${entry.ghost ? styles.ghost : ""} ${entry.id === selectedId ? styles.active : ""}`}
                    disabled={!enabled}
                    title={entryTitle(entry, at !== null, Date.now(), m)}
                    onClick={() => {
                      if (commit === null) return;
                      if (entry.ghost) onShowGhost(commit);
                      else onSelectCommit(entry.id);
                    }}
                  >
                    {entry.ghost ? (
                      <svg viewBox="0 0 24 24" width="12" height="12" {...icon} className={styles.glyph}>
                        <path d={GHOST} />
                      </svg>
                    ) : (
                      <span className={styles.dot} style={{ background: color == null ? "var(--text-3)" : `var(--b${color % 8})` }} />
                    )}
                    <span className={styles.label}>{entryLabel(entry)}</span>
                    <span className={styles.action}>{entry.action}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
