import type { LineHistory } from "../../lib/bindings";
import { formatAgo, formatCount, formatDateTime, shortHash } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { DiffView } from "./DiffView";
import { countChanges } from "./lineRange";
import styles from "./BlameView.module.css";

interface LineHistoryViewProps {
  history: LineHistory;
  /** The file's path in the commit the blame is shown at. */
  path: string;
  onSelectCommit: (id: string) => void;
}

/** The commits that changed a range of lines, newest first, each with the part of its diff that touches them. */
export function LineHistoryView({ history, path, onSelectCommit }: LineHistoryViewProps) {
  const m = useT();
  if (history.changes.length === 0) return <p className={styles.note}>{m.lineHistory.none}</p>;
  const now = Date.now();
  return (
    <div className={styles.changes}>
      {history.changes.map(({ commit, diff }) => {
        const { added, removed } = countChanges(diff);
        return (
          <section key={commit.id} className={styles.change}>
            <button
              type="button"
              className={styles.changeHead}
              title={`${commit.author} · ${formatDateTime(commit.time ?? 0)}`}
              onClick={() => onSelectCommit(commit.id)}
            >
              <code>{shortHash(commit.id)}</code>
              <span className={styles.summary}>{commit.summary}</span>
              <span className={styles.counts}>
                {added > 0 && <span className={styles.added}>+{formatCount(added)}</span>}
                {removed > 0 && <span className={styles.removed}>−{formatCount(removed)}</span>}
              </span>
              <span className={styles.who}>{commit.author}</span>
              <span className={styles.ago}>{formatAgo(commit.time ?? 0, now, m)}</span>
            </button>
            {diff.path !== path && <p className={styles.renamed}>{m.blame.renamedFrom(diff.path)}</p>}
            <DiffView diff={diff} mode="unified" />
          </section>
        );
      })}
      {history.truncated && <p className={styles.note}>{m.lineHistory.truncated}</p>}
    </div>
  );
}
