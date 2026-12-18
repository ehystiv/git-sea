import { describe, expect, it } from "vitest";
import { en } from "../../lib/i18n/en";
import { MAX_SAVED, currentSearch, describeSaved, filterSaved, isSaved, removeSaved, savedOf, toggleSaved, type SavedSearch } from "./saved";

const main = { kind: "Branch", name: "main" } as const;
const dev = { kind: "Branch", name: "dev" } as const;

describe("currentSearch", () => {
  it("collapses the spaces and drops an empty filter", () => {
    expect(currentSearch("  author:ann   fix ", [])).toEqual({ search: "author:ann fix", filter: null });
  });

  it("keeps a filter alone, and gives null when there is nothing", () => {
    expect(currentSearch(" ", [main])).toEqual({ search: "", filter: [main] });
    expect(currentSearch("", null)).toBeNull();
  });
});

describe("toggleSaved", () => {
  const a: SavedSearch = { search: "fix", filter: [main, dev] };
  const b: SavedSearch = { search: "", filter: [dev] };

  it("adds to the front and forgets on a second toggle, whatever the order of the refs", () => {
    let all = toggleSaved({}, "/r", a);
    all = toggleSaved(all, "/r", b);
    expect(savedOf(all, "/r")).toEqual([b, a]);
    expect(isSaved(savedOf(all, "/r"), { search: "fix", filter: [dev, main] })).toBe(true);
    all = toggleSaved(all, "/r", { search: "fix", filter: [dev, main] });
    expect(savedOf(all, "/r")).toEqual([b]);
  });

  it("tells a search with a filter from the same search without", () => {
    const all = toggleSaved({}, "/r", a);
    expect(isSaved(savedOf(all, "/r"), { search: "fix", filter: null })).toBe(false);
    expect(isSaved(savedOf(all, "/r"), null)).toBe(false);
  });

  it("keeps repositories apart and drops a repository left empty", () => {
    let all = toggleSaved(toggleSaved({}, "/r", a), "/s", a);
    all = removeSaved(all, "/r", a);
    expect(Object.keys(all)).toEqual(["/s"]);
    expect(removeSaved(all, "/s", b)).toEqual(all);
  });

  it("keeps at most MAX_SAVED per repository", () => {
    let all = {};
    for (let i = 0; i <= MAX_SAVED; i++) all = toggleSaved(all, "/r", { search: `q${i}`, filter: null });
    expect(savedOf(all, "/r")).toHaveLength(MAX_SAVED);
    expect(savedOf(all, "/r")[0]?.search).toBe(`q${MAX_SAVED}`);
  });
});

describe("describeSaved", () => {
  it("shows the text first and the branches as detail", () => {
    expect(describeSaved({ search: "fix", filter: [main, dev] }, en)).toEqual({ label: "fix", detail: "Only main, dev" });
    expect(describeSaved({ search: "fix", filter: null }, en)).toEqual({ label: "fix", detail: null });
  });

  it("shows the branches as label for a filter alone", () => {
    expect(describeSaved({ search: "", filter: [main] }, en)).toEqual({ label: "Only main", detail: null });
  });
});

describe("filterSaved", () => {
  const list: SavedSearch[] = [
    { search: "author:Ann", filter: null },
    { search: "", filter: [dev] },
  ];

  it("matches the text or a branch name", () => {
    expect(filterSaved(list, "ann")).toEqual([list[0]]);
    expect(filterSaved(list, "DEV")).toEqual([list[1]]);
    expect(filterSaved(list, " ")).toBe(list);
  });
});
