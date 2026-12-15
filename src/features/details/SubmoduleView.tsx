import type { SubmoduleChange, SubmoduleCommit } from "../../lib/bindings";
import { formatAgo, formatDateTime, shortHash } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { submoduleNote } from "./submodule";
import styles from "./SubmoduleView.module.css";

interface SubmoduleViewProps {
  change: SubmoduleChange;
  /** Opens a repository in a new tab; without it there is no button to open the submodule. */
  onOpenRepo?: (path: string) => void;
}

/** How a commit moved a submodule: the submodule's commits that came in and went out. */
export function SubmoduleView({ change, onOpenRepo }: SubmoduleViewProps) {
  const m = useT();
  const now = Date.now();
  const repoPath = change.repoPath;
  return (
    <div className={`${styles.view} selectable`}>
      <div className={styles.head}>
        <span className={styles.range}>
          {change.oldId && <code>{shortHash(change.oldId)}</code>}
          {change.oldId && change.newId && " → "}
          {change.newId && <code>{shortHash(change.newId)}</code>}
        </span>
        {repoPath !== null && onOpenRepo && (
          <button type="button" className={styles.open} title={m.submodule.openTitle} onClick={() => onOpenRepo(repoPath)}>
            {m.submodule.open}
          </button>
        )}
      </div>
      <p className={styles.note}>{submoduleNote(change, m)}</p>
      {change.added.length > 0 && change.removed.length > 0 && <h4 className={styles.group}>{m.submodule.broughtIn}</h4>}
      <CommitList commits={change.added} kind="in" now={now} />
      {change.removed.length > 0 && <h4 className={styles.group}>{m.submodule.takenOut}</h4>}
      <CommitList commits={change.removed} kind="out" now={now} />
      {change.truncated && <p className={styles.note}>{m.submodule.truncated}</p>}
    </div>
  );
}

function CommitList({ commits, kind, now }: { commits: SubmoduleCommit[]; kind: "in" | "out"; now: number }) {
  const m = useT();
  if (commits.length === 0) return null;
  return (
    <ul className={styles.list}>
      {commits.map((commit) => (
        <li key={commit.id} className={`${styles.commit} ${styles[kind]}`} title={`${commit.id}\n${commit.author} · ${formatDateTime(commit.time ?? 0)}`}>
          <code>{shortHash(commit.id)}</code>
          <span className={styles.summary}>{commit.summary}</span>
          <span className={styles.who}>{commit.author}</span>
          <span className={styles.ago}>{formatAgo(commit.time ?? 0, now, m)}</span>
        </li>
      ))}
    </ul>
  );
}
