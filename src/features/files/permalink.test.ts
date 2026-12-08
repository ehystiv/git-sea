import { describe, expect, it } from "vitest";
import type { RepoWeb } from "../../lib/bindings";
import { filePermalink } from "./permalink";

const github: RepoWeb = {
  name: "GitHub",
  commitUrl: "https://github.com/o/r/commit/",
  issueUrl: "https://github.com/o/r/issues/",
  mergeRequestUrl: null,
  fileUrl: "https://github.com/o/r/blob/",
  lineAnchor: "#L",
};
const bitbucket: RepoWeb = { ...github, name: "Bitbucket", fileUrl: "https://bitbucket.org/w/r/src/", lineAnchor: "#lines-" };
const id = "0123456789abcdef0123456789abcdef01234567";

describe("filePermalink", () => {
  it("points at a file at a commit", () => {
    expect(filePermalink(github, id, "src/main.rs")).toBe(`https://github.com/o/r/blob/${id}/src/main.rs`);
  });

  it("points at a line with the service's anchor", () => {
    expect(filePermalink(github, id, "a.ts", 42)).toBe(`https://github.com/o/r/blob/${id}/a.ts#L42`);
    expect(filePermalink(bitbucket, id, "a.ts", 7)).toBe(`https://bitbucket.org/w/r/src/${id}/a.ts#lines-7`);
  });

  it("escapes each part of the path but keeps the slashes", () => {
    expect(filePermalink(github, id, "docs/a b/#1?.md")).toBe(`https://github.com/o/r/blob/${id}/docs/a%20b/%231%3F.md`);
  });

  it("is null without a known file page", () => {
    expect(filePermalink(null, id, "a.ts")).toBeNull();
    expect(filePermalink({ ...github, fileUrl: null, lineAnchor: null }, id, "a.ts", 3)).toBeNull();
  });

  it("leaves out the line when the service has no line anchor", () => {
    expect(filePermalink({ ...github, lineAnchor: null }, id, "a.ts", 3)).toBe(`https://github.com/o/r/blob/${id}/a.ts`);
  });
});
