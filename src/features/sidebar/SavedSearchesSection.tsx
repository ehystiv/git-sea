import { useState } from "react";
import { useT } from "../../lib/i18n";
import { describeSaved, filterSaved, savedKey, type SavedSearch } from "../saved/saved";
import styles from "./Sidebar.module.css";

const icon = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const SEARCH = "M11 3a8 8 0 1 0 0 16a8 8 0 1 0 0-16z m10 18-4.3-4.3";
const FUNNEL = "M22 3H2l8 9.46V19l4 2v-8.54z";

interface SavedSearchesSectionProps {
  saved: readonly SavedSearch[];
  /** The sidebar's filter text. */
  filter: string;
  /** The search and filter in use now, to mark the saved one that matches. */
  current: SavedSearch | null;
  onApply: (saved: SavedSearch) => void;
  onForget: (saved: SavedSearch) => void;
}

/** "Saved searches" group of the sidebar; absent when there are none. */
export function SavedSearchesSection({ saved, filter, current, onApply, onForget }: SavedSearchesSectionProps) {
  const m = useT();
  const [open, setOpen] = useState(true);
  const entries = filterSaved(saved, filter);
  if (entries.length === 0) return null;
  const currentKey = current === null ? null : savedKey(current);

  return (
    <section className={styles.group}>
      <h3>
        <button type="button" className={styles.heading} aria-expanded={open} title={m.saved.hint} onClick={() => setOpen((o) => !o)}>
          <svg viewBox="0 0 24 24" width="11" height="11" {...icon} className={open ? undefined : styles.closed}>
            <path d="m6 9 6 6 6-6" />
          </svg>
          {m.saved.title}
          <span className={styles.count}>{entries.length}</span>
        </button>
      </h3>
      {open && (
        <ul>
          {entries.map((entry) => {
            const key = savedKey(entry);
            const { label, detail } = describeSaved(entry, m);
            return (
              <li key={key} className={styles.row}>
                <button
                  type="button"
                  className={`${styles.item} ${key === currentKey ? styles.active : ""}`}
                  aria-current={key === currentKey ? "true" : undefined}
                  title={detail ? `${label} · ${detail}` : label}
                  onClick={() => onApply(entry)}
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" {...icon} className={styles.glyph}>
                    <path d={entry.search === "" ? FUNNEL : SEARCH} />
                  </svg>
                  <span className={styles.label}>{label}</span>
                  {detail && <span className={styles.checkout}>{detail}</span>}
                </button>
                <button type="button" className={styles.filter} aria-label={m.saved.forgetLabel(label)} title={m.saved.forget} onClick={() => onForget(entry)}>
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
