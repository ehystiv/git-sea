import { useMemo, useState, type ReactNode } from "react";
import type { CommitSummary, PullRequestsReport } from "../../lib/bindings";
import { copyText } from "../../lib/clipboard";
import { formatCount, shortHash } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { openUrl } from "../ci/useCi";
import { pullLabel } from "../pulls/pulls";
import { releaseNotes, releaseNotesMarkdown, sectionTitle, type NoteEntry } from "./releaseNotes";
import styles from "./DetailsPanel.module.css";

interface ReleaseNotesViewProps {
  /** The commits only in the newer side, newest first; null while the history is not loaded far enough. */
  commits: readonly CommitSummary[] | null;
  pulls: PullRequestsReport | null;
  /** `v1.0.0...v1.1.0`: the heading of the copied Markdown. */
  title: string;
  onSelectCommit: (id: string) => void;
}

/** What the newer side of a comparison brings, as a release page: by type, with requests and authors. */
export function ReleaseNotesView({ commits, pulls, title, onSelectCommit }: ReleaseNotesViewProps) {
  const m = useT();
  const notes = useMemo(() => (commits ? releaseNotes(commits, pulls) : null), [commits, pulls]);
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");

  if (!notes) return <p className={styles.empty}>{m.releaseNotes.notLoaded}</p>;
  if (notes.commits === 0 && notes.pulls.length === 0) return <p className={styles.empty}>{m.releaseNotes.empty}</p>;

  const provider = pulls?.provider ?? null;
  const copyMarkdown = async () => {
    setCopy((await copyText(releaseNotesMarkdown(notes, title, provider, m))) ? "done" : "failed");
    setTimeout(() => setCopy("idle"), 1500);
  };
  const entry = (item: NoteEntry) => (
    <li key={item.commit.id}>
      <button type="button" className={styles.noteEntry} onClick={() => onSelectCommit(item.commit.id)} title={item.commit.summary}>
        <code>{shortHash(item.commit.id)}</code>
        <span>
          {item.scope && <b>{item.scope}: </b>}
          {item.description}
        </span>
      </button>
    </li>
  );
  const section = (key: string, heading: string, count: number, body: ReactNode) => (
    <section key={key} className={styles.section}>
      <h3>
        {heading} <span className={styles.count}>{formatCount(count)}</span>
      </h3>
      <ul className={styles.noteList}>{body}</ul>
    </section>
  );

  return (
    <>
      <div className={styles.notesBar}>
        <button type="button" className={styles.link} onClick={copyMarkdown}>
          {copy === "done" ? m.releaseNotes.copied : copy === "failed" ? m.releaseNotes.copyFailed : m.releaseNotes.copy}
        </button>
      </div>
      {notes.breaking.length > 0 && section("breaking", m.releaseNotes.breaking, notes.breaking.length, notes.breaking.map(entry))}
      {notes.sections.map((s) => section(s.type ?? "", sectionTitle(s.type, m), s.entries.length, s.entries.map(entry)))}
      {notes.pulls.length > 0 &&
        section(
          "pulls",
          m.releaseNotes.pulls,
          notes.pulls.length,
          notes.pulls.map((pull) => {
            const label = pullLabel(provider, pull.number);
            const url = pull.url;
            return (
              <li key={pull.number}>
                <button type="button" className={styles.noteEntry} title={url ? m.pulls.open(label) : undefined} onClick={() => (url ? openUrl(url) : onSelectCommit(pull.commit))}>
                  <code>{label}</code>
                  <span>{pull.title}</span>
                </button>
              </li>
            );
          }),
        )}
      {section(
        "authors",
        m.releaseNotes.authors,
        notes.authors.length,
        notes.authors.map((author) => (
          <li key={author.name} className={styles.noteAuthor}>
            <span>{author.name}</span>
            <span className={styles.count}>{formatCount(author.commits)}</span>
          </li>
        )),
      )}
    </>
  );
}
