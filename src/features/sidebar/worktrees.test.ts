import { describe, expect, it } from "vitest";
import type { WorktreeEntry } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { checkedOut, filterWorktrees, folderName, worktreeTitle } from "./worktrees";

function worktree(path: string, extra: Partial<WorktreeEntry> = {}): WorktreeEntry {
  return { path, branch: null, head: null, main: false, bare: false, locked: false, missing: false, ...extra };
}

const HEAD = "0123456789abcdef0123456789abcdef01234567";

describe("worktrees", () => {
  it("names a worktree by its last folder, on any platform", () => {
    expect(folderName("/home/me/src/app-feature")).toBe("app-feature");
    expect(folderName("/home/me/src/app/")).toBe("app");
    expect(folderName("C:\\Users\\me\\app-fix")).toBe("app-fix");
    expect(folderName("app")).toBe("app");
  });

  it("says what is checked out: a branch, a detached commit, nothing yet or a bare repository", () => {
    expect(checkedOut(worktree("/a", { branch: "feature/x", head: HEAD }), en)).toBe("feature/x");
    expect(checkedOut(worktree("/a", { head: HEAD }), en)).toBe(HEAD.slice(0, 7));
    expect(checkedOut(worktree("/a"), en)).toBe(en.worktrees.noCommit);
    expect(checkedOut(worktree("/a.git", { bare: true, main: true }), en)).toBe(en.worktrees.bare);
  });

  it("puts the path, the checkout and the state in the tooltip", () => {
    const title = worktreeTitle(worktree("/src/app-fix", { head: HEAD, locked: true }), en);
    expect(title.split("\n")).toEqual(["/src/app-fix", en.worktrees.detached(HEAD.slice(0, 7)), en.worktrees.locked, en.worktrees.open]);
    const gone = worktreeTitle(worktree("/src/old", { branch: "old", missing: true }), en);
    expect(gone.split("\n")).toEqual(["/src/old", "old", en.worktrees.missing]);
    expect(worktreeTitle(worktree("/src/app", { branch: "main", main: true }), en)).toContain(en.worktrees.main);
  });

  it("filters by path or branch, ignoring case", () => {
    const entries = [worktree("/src/app", { branch: "main" }), worktree("/src/app-fix", { branch: "Fix/Login" })];
    expect(filterWorktrees(entries, "")).toHaveLength(2);
    expect(filterWorktrees(entries, "login").map((e) => e.path)).toEqual(["/src/app-fix"]);
    expect(filterWorktrees(entries, "APP-")).toHaveLength(1);
    expect(filterWorktrees(entries, "nothing")).toEqual([]);
  });
});
