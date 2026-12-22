// Compares the timings of two builds of `bench_walk` and prints a Markdown table.
//
//     node scripts/bench/compare.mjs <base.txt> <head.txt>
//
// Each file holds the output of several runs of one build. Other work on the machine only ever makes
// a run slower, so the fastest run of each side is the one compared. Slowdowns are GitHub Actions
// warnings and don't fail the job; a graph layout that breaks its own rules does.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** A slowdown is reported when it is over both limits: small timings vary by a lot in percentage. */
export const SLOWER_RATIO = 1.2;
export const SLOWER_MS = 5;

/** Prefix of the line, name of the timing on it, and its label in the table. */
const TIMINGS = [
  ["commits=", "setup", "Walk: setup"],
  ["commits=", "first_chunk", "Walk: first chunk"],
  ["commits=", "total", "Walk and layout: total"],
  ["cache:", "write", "Cache: write"],
  ["cache:", "load", "Cache: load"],
  ["cache:", "reopen_total", "Cache: reopen, total"],
];

/** Reads the output of one or more runs of `bench_walk`. */
export function parseRuns(text) {
  const lines = text.split(/\r?\n/);
  const best = {};
  for (const [prefix, name, label] of TIMINGS) {
    const values = lines
      .filter((line) => line.startsWith(prefix))
      .map((line) => line.match(new RegExp(`(?:^|\\s)${name}=(\\d+)ms`)))
      .filter((match) => match !== null)
      .map((match) => Number(match[1]));
    if (values.length > 0) best[label] = Math.min(...values);
  }
  const checks = lines.filter((line) => line.startsWith("layout check:"));
  return {
    runs: checks.length,
    commits: Number(text.match(/^commits=(\d+)/m)?.[1] ?? 0),
    layoutErrors: checks.filter((line) => !line.startsWith("layout check: Ok")),
    best,
  };
}

/** One row per timing; `base` is null for a timing that the base build doesn't print. */
export function compare(base, head) {
  return Object.entries(head.best).map(([label, ms]) => {
    const before = base.best[label] ?? null;
    const slower = before !== null && ms > before * SLOWER_RATIO && ms - before > SLOWER_MS;
    return { label, base: before, head: ms, slower };
  });
}

function change(row) {
  if (!row.base) return "–";
  const percent = Math.round((row.head / row.base - 1) * 100);
  return `${percent > 0 ? "+" : ""}${percent}%${row.slower ? " ⚠️" : ""}`;
}

export function markdown(rows, head) {
  return [
    `### Commit walk and layout, ${head.commits} commits`,
    "",
    "| | Base | This change | Difference |",
    "|---|--:|--:|--:|",
    ...rows.map((r) => `| ${r.label} | ${r.base ?? "–"} ms | ${r.head} ms | ${change(r)} |`),
    "",
    `Fastest of ${head.runs} runs for each build, on the same machine.`,
  ].join("\n");
}

function main([baseFile, headFile]) {
  if (!baseFile || !headFile) throw new Error("usage: compare.mjs <base.txt> <head.txt>");
  const base = parseRuns(readFileSync(baseFile, "utf8"));
  const head = parseRuns(readFileSync(headFile, "utf8"));
  if (Object.keys(head.best).length < TIMINGS.length) {
    throw new Error(`some timings are missing from ${headFile}: did the output of bench_walk change?`);
  }

  const rows = compare(base, head);
  console.log(markdown(rows, head));
  // On stderr, so that they stay out of the job summary: Actions reads both.
  for (const row of rows.filter((r) => r.slower)) {
    console.error(`::warning title=Slower than before::${row.label}: ${row.base} ms → ${row.head} ms`);
  }
  if (head.layoutErrors.length > 0) {
    console.error(`::error title=Wrong graph layout::${head.layoutErrors[0]}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
