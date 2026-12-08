import { useEffect, useState } from "react";
import type { RepoWeb } from "../../lib/bindings";
import { copyText } from "../../lib/clipboard";
import { useT } from "../../lib/i18n";
import { filePermalink } from "./permalink";
import styles from "./Files.module.css";

/** How long the button says the link was copied. */
const COPIED_MS = 1400;

export interface Permalinks {
  /** The hosting service, as shown to the user. */
  service: string;
  copied: boolean;
  /** Copies the link to the file, or to one of its lines (counted from 1). */
  copy: (line?: number) => void;
}

/** Copies permanent web links to a file at a commit; null when the service's file pages are unknown. */
export function usePermalinks(web: RepoWeb | null, commitId: string | null, path: string | null): Permalinks | null {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  if (!web || commitId === null || path === null || filePermalink(web, commitId, path) === null) return null;
  return {
    service: web.name,
    copied,
    copy: (line) => {
      const url = filePermalink(web, commitId, path, line);
      if (url) void copyText(url).then((done) => done && setCopied(true));
    },
  };
}

/** The button that copies the link to the whole file. */
export function PermalinkButton({ links }: { links: Permalinks }) {
  const m = useT();
  const title = links.copied ? m.files.linkCopied : m.files.copyLink(links.service);
  return (
    <button type="button" className={`${styles.history} ${links.copied ? styles.copied : ""}`} aria-label={title} title={title} onClick={() => links.copy()}>
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {links.copied ? (
          <path d="m5 12 5 5 9-10" />
        ) : (
          <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
        )}
      </svg>
    </button>
  );
}

/** A line number that copies the link to its line when there is one. */
export function LineNumber({ line, links, className }: { line: number; links: Permalinks | null; className: string }) {
  const m = useT();
  if (!links) return <span className={className}>{line}</span>;
  return (
    <button type="button" className={`${className} ${styles.lineLink}`} title={m.files.copyLineLink(line, links.service)} onClick={() => links.copy(line)}>
      {line}
    </button>
  );
}
