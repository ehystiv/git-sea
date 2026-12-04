import type { RepoWeb } from "../../lib/bindings";

/** Where tracker keys like `ABC-123` lead, set per repository. */
export interface Tracker {
  /** Address of an issue: `{key}` is replaced by the key, or the key is added at the end. */
  url: string;
  /** Project prefixes that are linked (`ABC`); empty links every key. */
  projects: string[];
}

/** What a commit message can link to: the hosting service (for `#123`, `!45`) and a tracker. */
export interface LinkRules {
  web: RepoWeb | null;
  tracker: Tracker | null;
}

export type Segment = { text: string; url?: undefined } | { text: string; url: string };

// One pass over the text, left to right; each alternative is a named group.
// `#123` and `!45` must not follow a letter, a digit, `&` (entities like `&#123;`) or `/` (paths).
// That character is matched as `pre`, not with a lookbehind, which older macOS WebKit cannot parse.
// Tracker keys need two or more characters before the dash, so `A-1` is left alone.
const PATTERN = /(?<url>https:\/\/[^\s<>"'`)\]]+[^\s<>"'`)\].,;:!?])|(?<pre>^|[^\w&/])(?<sign>[#!])(?<number>\d+)\b|\b(?<key>(?<project>[A-Z][A-Z0-9_]+)-\d+)\b/g;

/** Prefixes of standards and encodings, which look like tracker keys (`UTF-8`, `CVE-2024-1`). */
const NOT_PROJECTS = new Set(["UTF", "ISO", "SHA", "RFC", "CVE", "GPL", "LGPL", "AGPL", "TLS", "SSL", "HTTP", "IEEE", "ECMA"]);

/** Splits a commit message into plain text and links; adjacent plain text stays in one segment. */
export function linkify(text: string, rules: LinkRules): Segment[] {
  const tracker = rules.tracker && isHttps(trackerUrl(rules.tracker, "X-1")) ? rules.tracker : null;
  const projects = new Set(tracker?.projects.map((p) => p.trim().toUpperCase()).filter(Boolean) ?? []);
  const segments: Segment[] = [];
  let plain = "";
  let last = 0;
  for (const match of text.matchAll(PATTERN)) {
    const groups = match.groups ?? {};
    let url: string | null = null;
    if (groups.url) url = groups.url;
    else if (groups.sign === "#" && rules.web?.issueUrl) url = rules.web.issueUrl + groups.number;
    else if (groups.sign === "!" && rules.web?.mergeRequestUrl) url = rules.web.mergeRequestUrl + groups.number;
    else if (groups.key && tracker && (projects.size === 0 ? !NOT_PROJECTS.has(groups.project ?? "") : projects.has(groups.project ?? ""))) url = trackerUrl(tracker, groups.key);
    if (url === null) continue;
    const start = match.index + (groups.pre?.length ?? 0);
    plain += text.slice(last, start);
    if (plain) segments.push({ text: plain });
    plain = "";
    segments.push({ text: text.slice(start, match.index + match[0].length), url });
    last = match.index + match[0].length;
  }
  plain += text.slice(last);
  if (plain) segments.push({ text: plain });
  return segments;
}

/** The address of an issue in the tracker. */
export function trackerUrl(tracker: Tracker, key: string): string {
  const url = tracker.url.trim();
  return url.includes("{key}") ? url.split("{key}").join(key) : url + key;
}

/** Only `https` links are opened by the backend, so only those are offered. */
export function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/** Reads "ABC, ops  WEB" as project prefixes. */
export function parseProjects(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
}
