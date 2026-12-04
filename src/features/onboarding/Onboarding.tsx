import { useEffect, useRef, type ReactNode } from "react";
import { commands } from "../../lib/bindings";
import { useT } from "../../lib/i18n";
import { modShortcut } from "../../lib/platform";
import dialog from "../settings/SettingsDialog.module.css";
import { Illustration } from "./Illustration";
import { useOnboarding } from "./onboardingStore";
import { isLastStep, STEPS, type StepId } from "./steps";
import styles from "./Onboarding.module.css";

/** The site's guide, with every view, shortcut and menu. */
export const GUIDE_URL = "https://git-sea.ehystiv.dev/guide.html";

/** The welcome tour: a few pages on what git-sea does and where things are. */
export function Onboarding() {
  const open = useOnboarding((s) => s.open);
  if (!open) return null;
  return <Tour />;
}

function Tour() {
  const m = useT();
  const step = useOnboarding((s) => s.step);
  const move = useOnboarding((s) => s.move);
  const goTo = useOnboarding((s) => s.goTo);
  const close = useOnboarding((s) => s.close);
  const id = STEPS[step];
  const last = isLastStep(step);
  const nextRef = useRef<HTMLButtonElement>(null);

  // The arrows turn the pages and Esc closes; no other key reaches the views below.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Tab") return;
      event.stopPropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        move(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        move(-1);
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [move, close]);

  useEffect(() => {
    nextRef.current?.focus();
  }, [step]);

  const page = pages(m)[id];

  return (
    <div className={dialog.backdrop} onMouseDown={close}>
      <div className={`${dialog.dialog} ${styles.tour}`} role="dialog" aria-modal="true" aria-label={m.onboarding.dialog} onMouseDown={(e) => e.stopPropagation()}>
        <button type="button" className={`${dialog.close} ${styles.skip}`} aria-label={m.onboarding.skip} title={m.onboarding.skip} onClick={close}>
          ×
        </button>

        <div key={id} className={styles.page}>
          <Illustration step={id} />
          <h2 className={styles.title}>{page.title}</h2>
          <p className={styles.body}>{page.body}</p>
          {page.rows.length > 0 && (
            <ul className={styles.rows}>
              {page.rows.map(([keys, label]) => (
                <li key={label}>
                  <span className={styles.keys}>
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          )}
          {page.extra}
        </div>

        <footer className={styles.footer}>
          <div className={styles.dots} aria-label={m.onboarding.stepOf(step + 1, STEPS.length)}>
            {STEPS.map((s, i) => (
              <button key={s} type="button" className={i === step ? styles.dotOn : undefined} aria-label={m.onboarding.goTo(i + 1)} aria-current={i === step ? "step" : undefined} onClick={() => goTo(i)} />
            ))}
          </div>
          {step === 0 ? (
            <button type="button" className={dialog.button} onClick={close}>
              {m.onboarding.skip}
            </button>
          ) : (
            <button type="button" className={dialog.button} onClick={() => move(-1)}>
              {m.onboarding.back}
            </button>
          )}
          <button ref={nextRef} type="button" className={`${dialog.button} ${styles.primary}`} onClick={last ? close : () => move(1)}>
            {last ? m.onboarding.done : m.onboarding.next}
          </button>
        </footer>
      </div>
    </div>
  );
}

type Row = [keys: string[], label: string];

function pages(m: ReturnType<typeof useT>): Record<StepId, { title: string; body: string; rows: Row[]; extra?: ReactNode }> {
  const o = m.onboarding;
  return {
    welcome: { title: o.welcome.title, body: o.welcome.body, rows: [], extra: <p className={styles.note}>{o.welcome.readOnly}</p> },
    open: {
      title: o.open.title,
      body: o.open.body,
      rows: [
        [[modShortcut("O")], o.open.folder],
        [["git-sea ."], o.open.terminal],
        [[modShortcut("1–9")], o.open.tabs],
      ],
    },
    views: {
      title: o.views.title,
      body: o.views.body,
      rows: [
        [["1"], o.views.graph],
        [["2"], o.views.topology],
        [["3"], o.views.timeline],
        [["4"], o.views.stats],
      ],
    },
    details: {
      title: o.details.title,
      body: o.details.body,
      rows: [
        [["↵"], o.details.panel],
        [[o.details.shiftClick], o.details.compare],
        [[o.details.rightClick], o.details.menu],
      ],
    },
    palette: {
      title: o.palette.title,
      body: o.palette.body,
      rows: [
        [[modShortcut("K")], o.palette.palette],
        [[modShortcut(",")], o.palette.settings],
      ],
      extra: (
        <p className={styles.note}>
          {o.again}{" "}
          <button type="button" className={styles.link} onClick={() => void commands.openUrl(GUIDE_URL).catch(() => undefined)}>
            {o.guide}
          </button>
        </p>
      ),
    },
  };
}
