import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { ThemedToken } from "shiki/core";
import type { FileBlame } from "../../lib/bindings";
import { formatAgo, formatCount, formatDateTime, shortHash } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { blameRows } from "./blameModel";
import { describeError } from "../../lib/errors";
import { selectedLines, type LineRange } from "./lineRange";
import { LineHistoryView } from "./LineHistoryView";
import { useLineHistory } from "./useCommitDetails";
import { highlightLines } from "./highlight";
import { LineNumber, type Permalinks } from "../files/PermalinkControls";
import type { EditorOpener } from "../editor/useEditor";
import styles from "./BlameView.module.css";

/** Lines rendered before the user asks for the rest, as in the diff. */
const INITIAL_LINES = 1500;
/** Longer files are shown without syntax colours: tokenising them would hold up the panel. */
const MAX_HIGHLIGHT_LINES = 5000;

interface BlameViewProps {
  sessionId: string;
  blame: FileBlame;
  /** The commit the file is shown at: its own lines are marked. */
  commitId: string;
  onSelectCommit: (id: string) => void;
  /** Lets the line numbers copy a web link to their line. */
  links?: Permalinks | null;
  /** Opens the selected lines in the editor. */
  editor?: EditorOpener | null;
}

export function BlameView({ sessionId, blame, commitId, onSelectCommit, links = null, editor = null }: BlameViewProps) {
  const m = useT();
  const [showAll, setShowAll] = useState(false);
  /** The lines the text selection covers. */
  const [picked, setPicked] = useState<LineRange | null>(null);
  /** The lines whose history is shown in place of the blame. */
  const [range, setRange] = useState<LineRange | null>(null);
  const history = useLineHistory(sessionId, commitId, range ? blame.path : null, range);
  const root = useRef<HTMLDivElement>(null);
  const [tokens, setTokens] = useState<ThemedToken[][] | null>(null);
  const rows = useMemo(() => blameRows(blame), [blame]);
  const shown = showAll ? rows : rows.slice(0, INITIAL_LINES);

  useEffect(() => {
    let active = true;
    setTokens(null);
    setShowAll(false);
    setPicked(null);
    setRange(null);
    if (blame.lines.length <= MAX_HIGHLIGHT_LINES) {
      void highlightLines(blame.path, blame.lines).then((result) => {
        if (active) setTokens(result);
      });
    }
    return () => {
      active = false;
    };
  }, [blame]);

  useEffect(() => {
    const onChange = () => setPicked(root.current ? pickedLines(root.current) : null);
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, [range]);

  if (range) {
    return (
      <div className={styles.history}>
        <div className={styles.historyHead}>
          <button type="button" className={styles.back} onClick={() => setRange(null)}>
            ← {m.lineHistory.back}
          </button>
          <span className={styles.historyTitle}>{m.lineHistory.open(range.start, range.end)}</span>
          {history.data && (
            <span className={styles.ago}>{m.lineHistory.commits(history.data.changes.length, formatCount(history.data.changes.length))}</span>
          )}
        </div>
        {history.isError && <p className={styles.note}>{describeError(history.error, m)}</p>}
        {history.isPending && <p className={styles.note}>{m.lineHistory.loading}</p>}
        {history.data && <LineHistoryView history={history.data} path={blame.path} onSelectCommit={onSelectCommit} />}
      </div>
    );
  }

  if (blame.binary) return <p className={styles.note}>{m.diff.binary}</p>;
  if (blame.tooLarge) return <p className={styles.note}>{m.blame.tooLarge}</p>;
  if (blame.lines.length === 0) return <p className={styles.note}>{m.blame.empty}</p>;

  const now = Date.now();
  return (
    <div ref={root} className={`${styles.blame} selectable`}>
      {picked && (
        <div className={styles.pick}>
          <div className={styles.pickButtons}>
            <button
              type="button"
              // Keeps the text selection while the button is pressed.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setRange(picked);
                setPicked(null);
                document.getSelection()?.removeAllRanges();
              }}
            >
              {m.lineHistory.open(picked.start, picked.end)}
            </button>
            {editor && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                title={m.editor.openAtLine(picked.start, editor.editor)}
                onClick={() => editor.open(blame.path, picked.start)}
              >
                {m.editor.openLine(picked.start)}
              </button>
            )}
          </div>
        </div>
      )}
      {shown.map((row) => {
        const commit = row.commit;
        const own = commit?.id === commitId;
        const title = commit
          ? [
              `${shortHash(commit.id)} · ${commit.summary}`,
              `${commit.author} · ${formatDateTime(commit.time ?? 0)}`,
              row.sourcePath ? m.blame.renamedFrom(row.sourcePath) : null,
            ]
              .filter(Boolean)
              .join("\n")
          : undefined;
        return (
          <div
            key={row.line}
            data-line={row.line}
            className={`${styles.row} ${row.run % 2 ? styles.odd : ""} ${row.first ? styles.first : ""} ${own ? styles.own : ""}`}
            style={{ "--age": row.age } as CSSProperties}
          >
            {row.first && commit ? (
              <button type="button" className={styles.gutter} title={title} onClick={() => onSelectCommit(commit.id)}>
                <code>{shortHash(commit.id)}</code>
                <span className={styles.who}>{commit.author}</span>
                <span className={styles.ago}>{formatAgo(commit.time ?? 0, now, m)}</span>
              </button>
            ) : (
              <span className={styles.gutter} title={title} />
            )}
            <LineNumber line={row.line + 1} links={links} className={styles.no} />
            <span className={styles.code} data-code>
              <Code text={blame.lines[row.line] ?? ""} tokens={tokens?.[row.line]} />
            </span>
          </div>
        );
      })}
      {!showAll && rows.length > INITIAL_LINES && (
        <div className={styles.more}>
          <button type="button" onClick={() => setShowAll(true)}>
            {m.diff.showAll(formatCount(rows.length))}
          </button>
        </div>
      )}
    </div>
  );
}

/** The lines of the blame under `root` that the text selection covers, or null when it is elsewhere. */
function pickedLines(root: HTMLElement): LineRange | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const startRow = rowOf(range.startContainer, root);
  const endRow = rowOf(range.endContainer, root);
  if (!startRow || !endRow) return null;
  return selectedLines(Number(startRow.dataset.line), Number(endRow.dataset.line), endsAtLineStart(range, endRow));
}

/** The blame row that holds `node`. */
function rowOf(node: Node, root: HTMLElement): HTMLElement | null {
  const element = node instanceof HTMLElement ? node : node.parentElement;
  const row = element?.closest<HTMLElement>("[data-line]") ?? null;
  return row && root.contains(row) ? row : null;
}

/** Whether the selection ends before any code of `row`. */
function endsAtLineStart(range: Range, row: HTMLElement): boolean {
  const code = row.querySelector("[data-code]");
  if (!code) return false;
  const before = document.createRange();
  before.selectNodeContents(code);
  try {
    if (before.comparePoint(range.endContainer, range.endOffset) < 0) return true;
    before.setEnd(range.endContainer, range.endOffset);
    return before.toString() === "";
  } catch {
    return false;
  }
}

/** A line of code, with syntax colours when there are tokens. */
export function Code({ text, tokens }: { text: string; tokens?: ThemedToken[] }) {
  if (text === "" || tokens?.length === 0) return <> </>;
  if (!tokens) return <>{text}</>;
  return (
    <>
      {tokens.map((token, i) => (
        <span
          key={i}
          style={{
            color: token.color,
            fontStyle: (token.fontStyle ?? 0) & 1 ? "italic" : undefined,
            fontWeight: (token.fontStyle ?? 0) & 2 ? 600 : undefined,
          }}
        >
          {token.content}
        </span>
      ))}
    </>
  );
}
