import { useEffect, useState } from "react";
import type { ThemedToken } from "shiki/core";
import type { FileContent } from "../../lib/bindings";
import { formatBytes, formatCount, shortHash } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Code } from "../details/BlameView";
import { highlightLines } from "../details/highlight";
import { ImagePreview } from "../details/ImageView";
import { LineNumber, type Permalinks } from "./PermalinkControls";
import styles from "./Files.module.css";

/** Lines rendered before the user asks for the rest, as in the diff and the blame. */
const INITIAL_LINES = 1500;
/** Longer files are shown without syntax colours, as in the blame. */
const MAX_HIGHLIGHT_LINES = 5000;

interface ContentViewProps {
  content: FileContent;
  links?: Permalinks | null;
  /** For a submodule: opens its repository in a new tab; null when it can't be opened. */
  onOpenSubmodule?: (() => void) | null;
  /** For a submodule: false when its repository is known not to be on this computer. */
  cloned?: boolean;
}

/** A file as it is in a commit, with line numbers and syntax colours; the numbers copy links when given. */
export function ContentView({ content, links = null, onOpenSubmodule = null, cloned = true }: ContentViewProps) {
  const m = useT();
  const [showAll, setShowAll] = useState(false);
  const [tokens, setTokens] = useState<ThemedToken[][] | null>(null);

  useEffect(() => {
    let active = true;
    setTokens(null);
    setShowAll(false);
    if (content.kind !== "Submodule" && content.kind !== "Symlink" && content.lines.length <= MAX_HIGHLIGHT_LINES) {
      void highlightLines(content.path, content.lines).then((result) => {
        if (active) setTokens(result);
      });
    }
    return () => {
      active = false;
    };
  }, [content]);

  if (content.kind === "Submodule") {
    return (
      <p className={styles.note}>
        {m.files.submodule(shortHash(content.lines[0] ?? ""))}{" "}
        {onOpenSubmodule ? (
          <button type="button" className={styles.openSubmodule} title={m.submodule.openTitle} onClick={onOpenSubmodule}>
            {m.submodule.open}
          </button>
        ) : (
          !cloned && m.submodule.notCloned
        )}
      </p>
    );
  }
  if (content.kind === "Symlink") {
    return (
      <p className={styles.note}>
        {m.files.symlink} <code className="selectable">{content.lines[0] ?? ""}</code>
      </p>
    );
  }
  if (content.lfsSize !== null) return <p className={styles.note}>{m.files.lfs(formatBytes(content.lfsSize))}</p>;
  // An image shows as a picture; an SVG, being text, keeps its lines under it.
  const image = content.image ? <ImagePreview image={content.image} path={content.path} /> : null;
  if (image && (content.binary || content.tooLarge || content.lines.length === 0)) return image;
  if (content.binary) return <p className={styles.note}>{m.files.binary(formatBytes(content.size ?? 0))}</p>;
  if (content.tooLarge) return <p className={styles.note}>{m.files.tooLarge(formatBytes(content.size ?? 0))}</p>;
  if (content.lines.length === 0) return <p className={styles.note}>{m.files.empty}</p>;

  const shown = showAll ? content.lines : content.lines.slice(0, INITIAL_LINES);
  return (
    <>
      {image}
      <div className={`${styles.content} selectable`}>
      {shown.map((line, i) => (
        <div key={i} className={styles.line}>
          <LineNumber line={i + 1} links={links} className={styles.no} />
          <span className={styles.code}>
            <Code text={line} tokens={tokens?.[i]} />
          </span>
        </div>
      ))}
      {!showAll && content.lines.length > INITIAL_LINES && (
        <div className={styles.more}>
          <button type="button" onClick={() => setShowAll(true)}>
            {m.diff.showAll(formatCount(content.lines.length))}
          </button>
        </div>
      )}
      </div>
    </>
  );
}
