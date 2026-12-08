import { describe, expect, it } from "vitest";
import { isHttps, linkify, parseProjects, trackerUrl, type LinkRules } from "./messageLinks";

const github: LinkRules = {
  web: { name: "GitHub", commitUrl: "https://github.com/o/r/commit/", issueUrl: "https://github.com/o/r/issues/", mergeRequestUrl: null, fileUrl: null, lineAnchor: null },
  tracker: null,
};
const gitlab: LinkRules = {
  web: { name: "GitLab", commitUrl: "https://gitlab.com/g/r/-/commit/", issueUrl: "https://gitlab.com/g/r/-/issues/", mergeRequestUrl: "https://gitlab.com/g/r/-/merge_requests/", fileUrl: "https://gitlab.com/g/r/-/blob/", lineAnchor: "#L" },
  tracker: null,
};
const jira: LinkRules = { web: null, tracker: { url: "https://acme.atlassian.net/browse/{key}", projects: [] } };

const urls = (text: string, rules: LinkRules) => linkify(text, rules).filter((s) => s.url).map((s) => [s.text, s.url]);

describe("linkify", () => {
  it("links issue numbers to the hosting service", () => {
    expect(linkify("Fix crash (#12)", github)).toEqual([
      { text: "Fix crash (" },
      { text: "#12", url: "https://github.com/o/r/issues/12" },
      { text: ")" },
    ]);
    expect(linkify("#1,#2", github).map((s) => s.text)).toEqual(["#1", ",", "#2"]);
    expect(urls("#1 and #22", github)).toEqual([
      ["#1", "https://github.com/o/r/issues/1"],
      ["#22", "https://github.com/o/r/issues/22"],
    ]);
  });

  it("leaves numbers that are not references alone", () => {
    for (const text of ["a#12", "path/#3", "&#123;", "#12a", "color #fff", "#"]) {
      expect(urls(text, github), text).toEqual([]);
    }
  });

  it("links merge requests only where the service has them", () => {
    expect(urls("See !45.", gitlab)).toEqual([["!45", "https://gitlab.com/g/r/-/merge_requests/45"]]);
    expect(urls("See !45.", github)).toEqual([]);
  });

  it("links nothing without a known service or tracker", () => {
    expect(linkify("Fix #12 and ABC-3", { web: null, tracker: null })).toEqual([{ text: "Fix #12 and ABC-3" }]);
  });

  it("links tracker keys once a tracker is set", () => {
    expect(urls("ABC-123: fix login", jira)).toEqual([["ABC-123", "https://acme.atlassian.net/browse/ABC-123"]]);
    expect(urls("ABC-123", github)).toEqual([]);
    expect(urls("A-1 abc-12 XABC-1x", jira)).toEqual([]);
    expect(urls("UTF-8, ISO-8601, CVE-2024-1234", jira)).toEqual([]);
  });

  it("links only the chosen projects when some are listed", () => {
    const rules: LinkRules = { web: null, tracker: { url: "https://t.example/", projects: ["abc"] } };
    expect(urls("ABC-1, UTF-8, OPS-2", rules)).toEqual([["ABC-1", "https://t.example/ABC-1"]]);
  });

  it("ignores a tracker that is not https", () => {
    expect(urls("ABC-1", { web: null, tracker: { url: "http://t.example/", projects: [] } })).toEqual([]);
  });

  it("links https addresses and does not look inside them", () => {
    expect(urls("See https://example.com/ABC-1#2.", { ...github, tracker: jira.tracker })).toEqual([["https://example.com/ABC-1#2", "https://example.com/ABC-1#2"]]);
    expect(urls("(https://example.com/x)", github)).toEqual([["https://example.com/x", "https://example.com/x"]]);
  });
});

describe("trackers", () => {
  it("puts the key in place of {key}, or at the end", () => {
    expect(trackerUrl({ url: "https://t/{key}/view", projects: [] }, "A-1")).toBe("https://t/A-1/view");
    expect(trackerUrl({ url: " https://t/browse/ ", projects: [] }, "A-1")).toBe("https://t/browse/A-1");
  });

  it("checks the scheme", () => {
    expect(isHttps("https://t/x")).toBe(true);
    expect(isHttps("javascript:alert(1)")).toBe(false);
    expect(isHttps("not a url")).toBe(false);
  });

  it("reads project lists", () => {
    expect(parseProjects(" abc, OPS;web  ")).toEqual(["ABC", "OPS", "WEB"]);
    expect(parseProjects("")).toEqual([]);
  });
});
