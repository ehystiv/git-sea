import { describe, expect, it } from "vitest";
import { currentHead, headCommitId } from "./head";

describe("headCommitId", () => {
  it("returns the commit of a branch or of a detached HEAD", () => {
    expect(headCommitId({ kind: "Branch", name: "main", commit: "abc" })).toBe("abc");
    expect(headCommitId({ kind: "Detached", commit: "def" })).toBe("def");
  });

  it("returns null when there are no commits yet", () => {
    expect(headCommitId({ kind: "Unborn", name: "main" })).toBeNull();
  });
});

describe("currentHead", () => {
  const opened = { kind: "Branch", name: "main", commit: "abc" } as const;

  it("follows a checkout and a new commit", () => {
    expect(currentHead({ kind: "Head", name: "fix", commit: "def" }, opened)).toEqual({ kind: "Branch", name: "fix", commit: "def" });
    expect(currentHead({ kind: "Head", name: "HEAD", commit: "def" }, opened)).toEqual({ kind: "Detached", commit: "def" });
  });

  it("is where the tab opened until the refs are loaded", () => {
    expect(currentHead(null, opened)).toBe(opened);
  });
});
