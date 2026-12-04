import type { CSSProperties } from "react";
import type { StepId } from "./steps";
import styles from "./Onboarding.module.css";

const lane = (n: number): CSSProperties => ({ stroke: `var(--b${n})` });
const node = (n: number): CSSProperties => ({ stroke: `var(--b${n})`, fill: "var(--node)" });

/** A small drawing at the top of each page of the tour, in the colours of the branches. */
export function Illustration({ step }: { step: StepId }) {
  return (
    <svg className={styles.art} viewBox="0 0 240 96" aria-hidden="true">
      {step === "welcome" && <Graph />}
      {step === "open" && <Tabs />}
      {step === "views" && <Views />}
      {step === "details" && <Details />}
      {step === "palette" && <Palette />}
    </svg>
  );
}

function Graph() {
  return (
    <g className={styles.graph}>
      <path d="M20 52 H224" style={lane(0)} />
      <path d="M64 52 C82 52 78 26 96 26 H152 C170 26 166 52 184 52" style={lane(1)} />
      <path d="M120 52 C138 52 134 78 152 78 H210" style={lane(2)} />
      {[20, 64, 120, 184, 224].map((x) => (
        <circle key={x} cx={x} cy={52} r={6} style={node(0)} />
      ))}
      {[96, 124, 152].map((x) => (
        <circle key={x} cx={x} cy={26} r={6} style={node(1)} />
      ))}
      {[152, 182, 210].map((x) => (
        <circle key={x} cx={x} cy={78} r={6} style={node(2)} />
      ))}
      {/* A fish passing by. */}
      <path className={styles.fish} d="M28 20 q8 -7 16 0 q-8 7 -16 0 z M28 20 l-6 -4 v8 z" />
    </g>
  );
}

function Tabs() {
  return (
    <g className={styles.frame}>
      <rect x="30" y="14" width="180" height="70" rx="8" />
      <path d="M30 34 H210" />
      <rect className={styles.tabOn} x="38" y="19" width="48" height="15" rx="4" />
      <rect x="90" y="19" width="48" height="15" rx="4" />
      <path className={styles.folder} d="M96 50 h14 l5 5 h29 v22 h-48 z" />
      <path className={styles.arrow} d="M178 44 v20 m-7 -7 l7 7 l7 -7" />
    </g>
  );
}

function Views() {
  return (
    <g className={styles.frame}>
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(${14 + i * 55} 18)`}>
          <rect width="47" height="60" rx="6" />
          <text x="23.5" y="-4" className={styles.digit}>
            {i + 1}
          </text>
          {i === 0 && (
            <>
              <path d="M8 40 H39 M14 40 C20 40 18 22 26 22 H33" style={lane(1)} />
              <circle cx="14" cy="40" r="3" style={node(0)} />
              <circle cx="33" cy="22" r="3" style={node(1)} />
            </>
          )}
          {i === 1 && (
            <>
              <path d="M8 30 H39" style={lane(0)} />
              <rect x="16" y="24" width="15" height="12" rx="4" style={node(0)} />
            </>
          )}
          {i === 2 && [10, 16, 19, 30, 37].map((x, k) => <circle key={x} cx={x} cy={22 + (k % 3) * 9} r="2.5" style={node(k % 3)} />)}
          {i === 3 && [18, 30, 12, 24].map((h, k) => <rect key={k} className={styles.bar} x={8 + k * 8.5} y={50 - h} width="5" height={h} rx="1.5" />)}
        </g>
      ))}
    </g>
  );
}

function Details() {
  return (
    <g className={styles.frame}>
      <rect x="20" y="12" width="200" height="72" rx="8" />
      <path d="M96 12 V84" />
      <path d="M32 30 H58 M38 48 H78" style={lane(0)} />
      <circle cx="32" cy="48" r="5" style={node(0)} />
      <circle cx="78" cy="30" r="5" style={node(1)} />
      <rect className={styles.del} x="108" y="26" width="98" height="10" rx="2" />
      <rect className={styles.add} x="108" y="40" width="98" height="10" rx="2" />
      <rect className={styles.add} x="108" y="54" width="70" height="10" rx="2" />
      <path className={styles.line} d="M108 74 H190" />
    </g>
  );
}

function Palette() {
  return (
    <g className={styles.frame}>
      <rect x="40" y="12" width="160" height="74" rx="8" />
      <path d="M40 34 H200" />
      <path className={styles.line} d="M54 23 H120" />
      <rect className={styles.hit} x="46" y="40" width="148" height="13" rx="4" />
      <path className={styles.line} d="M54 46.5 H130 M54 62 H150 M54 76 H112" />
      <text x="186" y="27" className={styles.keyText}>
        K
      </text>
    </g>
  );
}
