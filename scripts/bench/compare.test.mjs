import { describe, expect, it } from "vitest";
import { compare, markdown, parseRuns } from "./compare.mjs";

const run = ({ total = 500, load = 40, layout = "Ok(12)" } = {}) =>
  [
    `commits=78000 lanes=40 chunks=20 commit_graph=false setup=300ms first_chunk=310ms total=${total}ms wall=${total + 1}ms`,
    `layout check: ${layout}`,
    `cache: file=9.5MB write=60ms load=${load}ms first_chunk_after_load=1ms reopen_total=${load + 9}ms`,
    "",
  ].join("\n");

describe("parseRuns", () => {
  it("keeps the fastest run of each timing", () => {
    const parsed = parseRuns(run({ total: 520, load: 40 }) + run({ total: 500, load: 44 }));
    expect(parsed.runs).toBe(2);
    expect(parsed.commits).toBe(78000);
    expect(parsed.best).toEqual({
      "Walk: setup": 300,
      "Walk: first chunk": 310,
      "Walk and layout: total": 500,
      "Cache: write": 60,
      "Cache: load": 40,
      "Cache: reopen, total": 49,
    });
  });

  it("finds a broken layout in any run", () => {
    expect(parseRuns(run()).layoutErrors).toEqual([]);
    const broken = run() + run({ layout: 'Err("row 3")' });
    expect(parseRuns(broken).layoutErrors).toEqual(['layout check: Err("row 3")']);
  });
});

describe("compare", () => {
  const slower = (base, head) =>
    compare(parseRuns(run(base)), parseRuns(run(head)))
      .filter((row) => row.slower)
      .map((row) => row.label);

  it("reports only what is clearly slower", () => {
    expect(slower({ total: 500 }, { total: 590 })).toEqual([]);
    expect(slower({ total: 500 }, { total: 610 })).toEqual(["Walk and layout: total"]);
    expect(slower({ total: 610 }, { total: 500 })).toEqual([]);
  });

  it("ignores a few milliseconds on a small timing", () => {
    expect(slower({ load: 4 }, { load: 8 })).toEqual([]);
  });

  it("accepts a timing that the base build doesn't have", () => {
    const head = parseRuns(run());
    const rows = compare(parseRuns(""), head);
    expect(rows.every((row) => row.base === null && !row.slower)).toBe(true);
    expect(markdown(rows, head)).toContain("| Cache: load | – ms | 40 ms | – |");
  });
});

describe("markdown", () => {
  it("shows the change and marks the slowdowns", () => {
    const head = parseRuns(run({ total: 700 }));
    const text = markdown(compare(parseRuns(run({ load: 50 })), head), head);
    expect(text).toContain("| Walk and layout: total | 500 ms | 700 ms | +40% ⚠️ |");
    expect(text).toContain("| Cache: load | 50 ms | 40 ms | -20% |");
  });
});
