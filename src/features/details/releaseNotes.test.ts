import { describe, expect, it } from "vitest";
import type { CommitSummary, PullRequest, PullRequestsReport } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { it as itMessages } from "../../lib/i18n/it";
import { divergence } from "../graph/range";
import { fakeIndex } from "../graph/testData";
import { commitsOnlyIn, pullOfSubject, refName, releaseNotes, releaseNotesMarkdown, sectionTitle } from "./releaseNotes";

const commit = (id: string, summary: string, author = "Ada", parents: string[] = ["p"], coAuthors: string[] | null = null): CommitSummary => ({
  id: id.padEnd(40, "0"),
  summary,
  author,
  time: 0,
  parents,
  coAuthors,
});

function pull(number: number, mergeCommit: string, title: string, url: string | null = null): PullRequest {
  return { number, title, author: null, state: "Merged", url, sourceBranch: "feature", targetBranch: "main", head: null, mergeCommit, updated: null };
}

const report = (pulls: PullRequest[], provider: PullRequestsReport["provider"] = "GitHub"): PullRequestsReport => ({
  provider,
  access: { kind: "ok", via: "Anonymous", runs: pulls.length },
  pulls,
});

describe("commitsOnlyIn", () => {
  it("keeps the commits of the newer tag only, newest first", () => {
    const index = fakeIndex([
      { id: "v2", parents: ["b"] },
      { id: "b", parents: ["a", "side"] },
      { id: "side", parents: ["v1"] },
      { id: "a", parents: ["v1"] },
      { id: "v1", parents: ["old"] },
      { id: "old" },
    ]);
    const range = divergence(index, index.indexOf("v2") ?? -1, index.indexOf("v1") ?? -1);
    expect(commitsOnlyIn(index, range.flags).map((c) => c.id)).toEqual(["v2", "b", "side", "a"]);
  });
});

describe("pullOfSubject", () => {
  it("reads GitHub's merge and squash subjects", () => {
    expect(pullOfSubject("Merge pull request #12 from ada/fast-graph")).toEqual({ number: 12, title: "ada/fast-graph" });
    expect(pullOfSubject("feat(graph): faster lanes (#45)")).toEqual({ number: 45, title: "feat(graph): faster lanes" });
  });

  it("ignores numbers elsewhere in the subject", () => {
    expect(pullOfSubject("fix: crash on #12 issue")).toBeNull();
    expect(pullOfSubject("Merge branch 'main' into feature")).toBeNull();
  });
});

describe("releaseNotes", () => {
  it("groups the commits by type, known types first and untyped ones last", () => {
    const notes = releaseNotes([
      commit("1", "chore: tidy"),
      commit("2", "zeta: odd type"),
      commit("3", "Update README"),
      commit("4", "fix(ui): button"),
      commit("5", "feat!: new format"),
      commit("6", "feat(graph): lanes"),
    ]);
    expect(notes.sections.map((s) => s.type)).toEqual(["feat", "fix", "chore", "zeta", null]);
    expect(notes.sections[0]?.entries.map((e) => [e.scope, e.description])).toEqual([
      [null, "new format"],
      ["graph", "lanes"],
    ]);
    expect(notes.sections[notes.sections.length - 1]?.entries[0]?.description).toBe("Update README");
    expect(notes.breaking.map((e) => e.description)).toEqual(["new format"]);
    expect(notes.commits).toBe(6);
  });

  it("leaves merges out of the sections but takes their pull requests", () => {
    const notes = releaseNotes([commit("m", "Merge pull request #7 from ada/x", "Ada", ["a", "b"]), commit("a", "feat: x")]);
    expect(notes.commits).toBe(1);
    expect(notes.sections.flatMap((s) => s.entries).map((e) => e.commit.summary)).toEqual(["feat: x"]);
    expect(notes.pulls).toEqual([{ number: 7, title: "ada/x", url: null, commit: "m".padEnd(40, "0") }]);
  });

  it("takes titles and links from the service, and finds requests the subject does not name", () => {
    const notes = releaseNotes(
      [commit("s", "feat: squashed (#3)"), commit("g", "Merge branch 'x' into 'main'", "Bo", ["a", "b"])],
      report([pull(3, "s".padEnd(40, "0"), "Squashed feature", "https://example.com/3"), pull(9, "g".padEnd(40, "0"), "From GitLab")], "GitLab"),
    );
    expect(notes.pulls.map((p) => [p.number, p.title, p.url])).toEqual([
      [3, "Squashed feature", "https://example.com/3"],
      [9, "From GitLab", null],
    ]);
    // The number is in the pull requests: it is not repeated in the line.
    expect(notes.sections[0]?.entries[0]?.description).toBe("squashed");
  });

  it("counts authors and co-authors, most commits first", () => {
    const notes = releaseNotes([commit("1", "a", "Bo"), commit("2", "b", "Ada", ["p"], ["Bo"]), commit("3", "c", "Cy")]);
    expect(notes.authors).toEqual([
      { name: "Bo", commits: 2 },
      { name: "Ada", commits: 1 },
      { name: "Cy", commits: 1 },
    ]);
  });
});

describe("releaseNotesMarkdown", () => {
  it("writes the sections, the requests and the authors", () => {
    const notes = releaseNotes([commit("abcdef1", "feat(ui)!: dark mode (#4)"), commit("1234567", "fix: typo")], report([pull(4, "abcdef1".padEnd(40, "0"), "Dark mode", "https://example.com/4")]));
    expect(releaseNotesMarkdown(notes, "v1.0.0...v1.1.0", "GitHub", en)).toBe(
      [
        "## v1.0.0...v1.1.0",
        "",
        "### Breaking changes",
        "",
        "- **ui:** dark mode (abcdef1)",
        "",
        "### Features",
        "",
        "- **ui:** dark mode (abcdef1)",
        "",
        "### Bug fixes",
        "",
        "- typo (1234567)",
        "",
        "### Pull requests",
        "",
        "- [#4](https://example.com/4) Dark mode",
        "",
        "### Authors",
        "",
        "- Ada (2)",
        "",
      ].join("\n"),
    );
  });
});

describe("sectionTitle", () => {
  it("names known types in the language, and keeps the others as written", () => {
    expect(sectionTitle("fix", itMessages)).toBe("Correzioni");
    expect(sectionTitle("wip", en)).toBe("wip");
    expect(sectionTitle(null, en)).toBe("Other changes");
  });
});

describe("refName", () => {
  it("prefers tags, then branches", () => {
    const label = (name: string, kind: "Tag" | "Branch" | "Remote") => ({ commit: "c", name, kind });
    expect(refName([label("origin/main", "Remote"), label("main", "Branch"), label("v1.2", "Tag"), label("v1.10", "Tag")])).toEqual({ name: "v1.10", tag: true });
    expect(refName([label("origin/main", "Remote"), label("main", "Branch")])).toEqual({ name: "main", tag: false });
    expect(refName([])).toBeNull();
  });
});
