import { useT } from "../../lib/i18n";
import type { EditorOpener } from "./useEditor";
import styles from "./OpenInEditor.module.css";

interface OpenInEditorButtonProps {
  opener: EditorOpener;
  path: string;
  /** The line to open at, counted from 1. */
  line?: number | null;
  /** Set when the file is not in the working copy (deleted by the change). */
  disabled?: boolean;
}

/** Opens the file, as it is now in the working copy, in the user's editor; shows why it could not. */
export function OpenInEditorButton({ opener, path, line = null, disabled = false }: OpenInEditorButtonProps) {
  const m = useT();
  const title = line === null ? m.editor.open(opener.editor) : m.editor.openAtLine(line, opener.editor);
  return (
    <>
      {opener.error && (
        <span className={styles.error} role="alert" title={opener.error}>
          {opener.error}
        </span>
      )}
      <button type="button" className={styles.button} aria-label={title} title={disabled ? m.editor.notInWorkdir : title} disabled={disabled} onClick={() => opener.open(path, line ?? undefined)}>
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
        </svg>
      </button>
    </>
  );
}
