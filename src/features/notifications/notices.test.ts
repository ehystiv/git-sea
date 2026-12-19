import { describe, expect, it } from "vitest";
import type { CiRun, FetchState, RefLabel } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { it as itMessages } from "../../lib/i18n/it";
import { ciNotice, failedRunKeys, fetchNotice, headBranch, newFailures } from "./notices";

function fetched(lastSuccessMs: number | null, newCommits: FetchState["newCommits"] = []): FetchState {
  return { hasRemotes: true, running: false, lastSuccessMs, lastError: null, newCommits };
}

function run(over: Partial<CiRun> = {}): CiRun {
  return {
    provider: "GitHub",
    workflow: "CI",
    path: ".github/workflows/ci.yml",
    commit: "a".repeat(40),
    branch: "main",
    event: "push",
    status: "Failure",
    url: null,
    created: "2026-12-19T10:00:00Z",
    ...over,
  };
}

describe("fetchNotice", () => {
  const news = [
    { branch: "main", upstream: "origin/main", commits: 3 },
    { branch: "dev", upstream: "origin/dev", commits: 1 },
  ];

  it("names every followed branch a new fetch moved", () => {
    expect(fetchNotice(fetched(2000, news), 1000, "git-sea", en)).toEqual({
      title: "git-sea",
      body: "3 new commits on origin/main\n1 new commit on origin/dev",
    });
  });

  it("is in the UI language", () => {
    expect(fetchNotice(fetched(2000, news), 1000, "git-sea", itMessages)?.body).toBe("3 nuovi commit su origin/main\n1 nuovo commit su origin/dev");
  });

  it("says nothing about the state found when the tab opens", () => {
    expect(fetchNotice(fetched(2000, news), undefined, "git-sea", en)).toBeNull();
  });

  it("says nothing twice about the same fetch", () => {
    expect(fetchNotice(fetched(2000, news), 2000, "git-sea", en)).toBeNull();
  });

  it("follows a first fetch that ends after the tab opened", () => {
    expect(fetchNotice(fetched(2000, news), null, "git-sea", en)).not.toBeNull();
  });

  it("says nothing when no followed branch moved, or no fetch worked", () => {
    expect(fetchNotice(fetched(2000), 1000, "git-sea", en)).toBeNull();
    expect(fetchNotice(fetched(null), null, "git-sea", en)).toBeNull();
  });
});

describe("headBranch", () => {
  const label = (name: string, kind: RefLabel["kind"]): RefLabel => ({ name, kind, commit: "a".repeat(40) });

  it("is the branch HEAD is on", () => {
    expect(headBranch([label("origin/main", "Remote"), label("feature", "Head")])).toBe("feature");
  });

  it("is null for a detached HEAD", () => {
    expect(headBranch([label("HEAD", "Head"), label("main", "Branch")])).toBeNull();
  });
});

describe("newFailures", () => {
  it("finds the runs on the branch that failed since the last report", () => {
    const old = run({ created: "2026-12-18T10:00:00Z" });
    const fresh = run();
    expect(newFailures([fresh, old], failedRunKeys([old]), "main")).toEqual([fresh]);
  });

  it("finds a run that was running and has failed", () => {
    const running = run({ status: "Running" });
    expect(newFailures([run()], failedRunKeys([running]), "main")).toHaveLength(1);
  });

  it("leaves out other branches, passes and the first report", () => {
    const runs = [run({ branch: "other" }), run({ status: "Success", created: "2026-12-19T11:00:00Z" })];
    expect(newFailures(runs, new Set(), "main")).toEqual([]);
    expect(newFailures([run()], null, "main")).toEqual([]);
    expect(newFailures([run()], new Set(), null)).toEqual([]);
  });
});

describe("ciNotice", () => {
  it("names each failed workflow once", () => {
    const failures = [run(), run({ commit: "b".repeat(40) }), run({ workflow: "Release" })];
    expect(ciNotice(failures, "main", "git-sea", en)).toEqual({ title: "git-sea", body: "CI failed on main\nRelease failed on main" });
  });

  it("is null without failures", () => {
    expect(ciNotice([], "main", "git-sea", en)).toBeNull();
  });
});
