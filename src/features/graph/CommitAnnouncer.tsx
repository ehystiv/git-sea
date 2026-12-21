import { useMemo } from "react";
import { useT } from "../../lib/i18n";
import { formatDateTime } from "../../lib/format";
import { announceCommit } from "./announce";
import type { GraphIndex } from "./GraphIndex";
import styles from "./CommitAnnouncer.module.css";

interface CommitAnnouncerProps {
  index: GraphIndex;
  /** Changes whenever the index gets new data. */
  version: number;
  /** Id of the selected commit, or null. */
  selectedId: string | null;
}

/**
 * The selected commit of a canvas view as a list that only screen readers see. It is a polite live
 * region, so moving the selection with the keyboard reads the new commit aloud.
 */
export function CommitAnnouncer({ index, version, selectedId }: CommitAnnouncerProps) {
  const m = useT();
  const lines = useMemo(() => {
    const at = selectedId === null ? null : index.indexOf(selectedId);
    return at === null ? null : announceCommit(index, at, formatDateTime, m);
    // `version` stands for the index's contents, which change in place.
  }, [index, version, selectedId, m]);

  return (
    <div className={styles.hidden} role="status" aria-live="polite" aria-atomic="true">
      {lines && (
        <ul aria-label={m.a11y.selection}>
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
