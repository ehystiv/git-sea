// Development only. The whole app in a plain browser, on a fake backend that serves a graph dump
// from public/dev-data (`?data=<name>`, default merges). Searches and the branch filter are
// approximated: a path search matches subjects, and a filtered graph keeps the full layout.
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "../styles/tokens.css";
import "../styles/global.css";
import { App } from "../app/App";
import { useTabs } from "../app/tabsStore";
import { initLanguage } from "../lib/i18n";
import { initTheme } from "../lib/theme";
import type { CiOverview, CiRun, CiRunsReport, CommitSummary, GraphRow, LoadEvent, RefFilter, RefLabel } from "../lib/bindings";

interface Dump {
  commits: CommitSummary[];
  rows: GraphRow[];
  refs: RefLabel[];
}

const name = new URLSearchParams(location.search).get("data") ?? "merges";
const dump = (await (await fetch(`/dev-data/${name}.json`)).json()) as Dump;
const callbacks = new Map<number, (message: unknown) => void>();
/** A function that the fake diffs move a few lines down, to show moved lines. */
const TOTAL = ["function total(items) {", "  return items.reduce((sum, item) => sum + item.price, 0);", "}"];
let nextCallback = 1;

/** The two sides of a made-up logo that the fake commits change, as SVG. */
const LOGO = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120"><path d="M10 80 Q40 50 80 80 T150 80" fill="none" stroke="#3b82f6" stroke-width="8"/><circle cx="120" cy="35" r="18" fill="#f59e0b"/></svg>`,
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120"><path d="M10 70 Q40 30 80 70 T150 70" fill="none" stroke="#0ea5e9" stroke-width="10"/><path d="M10 95 Q40 70 80 95 T150 95" fill="none" stroke="#14b8a6" stroke-width="6"/><circle cx="125" cy="30" r="14" fill="#f97316"/></svg>`,
];
function logoImage(side: 0 | 1) {
  const svg = LOGO[side] ?? "";
  return { format: "Svg", size: svg.length, dataUrl: `data:image/svg+xml;base64,${btoa(svg)}` };
}

/** Commits reachable from the refs of the filter (or from one commit), in walk order. */
function reachable(only: RefFilter[] | string): Set<number> {
  const position = new Map(dump.commits.map((c, i) => [c.id, i]));
  const local = (k: string) => k === "Head" || k === "Branch";
  const stack =
    typeof only === "string"
      ? [position.get(only) ?? 0]
      : dump.refs
          .filter((r) => only.some((f) => f.name === r.name && (f.kind === r.kind || (local(f.kind) && local(r.kind)))))
          .flatMap((r) => position.get(r.commit) ?? []);
  const seen = new Set<number>(stack);
  while (stack.length > 0) {
    for (const parent of dump.commits[stack.pop() ?? 0]?.parents ?? []) {
      const p = position.get(parent);
      if (p !== undefined && !seen.has(p)) {
        seen.add(p);
        stack.push(p);
      }
    }
  }
  return seen;
}

function load(args: { only: RefFilter[] | string | null; onEvent: { id: number } }): null {
  const send = callbacks.get(args.onEvent.id);
  if (!send) return null;
  const keep = args.only ? reachable(args.only) : null;
  const commits = dump.commits.filter((_, i) => !keep || keep.has(i));
  const rows = dump.rows.filter((_, i) => !keep || keep.has(i));
  const events: LoadEvent[] = [{ event: "refs", data: { refs: dump.refs } }];
  for (let i = 0; i < commits.length; i += 2000) {
    events.push({ event: "chunk", data: { commits: commits.slice(i, i + 2000), rows: rows.slice(i, i + 2000) } });
  }
  events.push({ event: "done", data: { total: commits.length, setupMs: 0, firstChunkMs: 0, totalMs: 0, maxLanes: 0, fromCache: false } });
  events.forEach((message, index) => setTimeout(() => send({ index, message }), 10 * index));
  return null;
}

/** A made-up CI: "CI" on pushes and pull requests to main, "Release" on v* tags, runs along main. */
function fakeCi(): { overview: CiOverview; runs: CiRunsReport } {
  const branchName = (r: RefLabel) => (r.kind === "Remote" ? r.name.replace(/^[^/]+\//, "") : r.name);
  const main = dump.refs.find((r) => r.kind === "Head") ?? dump.refs[0];
  const mainName = main ? branchName(main) : "main";
  const overview: CiOverview = {
    workflows: [
      { id: 0, provider: "GitHub", name: "CI", path: ".github/workflows/ci.yml", events: ["push", "pull_request"], approximate: false, webUrl: "https://github.com/example/repo/actions/workflows/ci.yml" },
      { id: 1, provider: "GitHub", name: "Release", path: ".github/workflows/release.yml", events: ["push"], approximate: false, webUrl: null },
      { id: 2, provider: "CircleCi", name: "nightly", path: ".circleci/config.yml", events: ["schedule"], approximate: true, webUrl: null },
    ],
    push: dump.refs.flatMap((r) => {
      const workflows = r.kind === "Tag" ? [1] : branchName(r) === mainName ? [0] : [];
      return workflows.length > 0 ? [{ kind: r.kind, name: r.name, branch: branchName(r), commit: r.commit, workflows }] : [];
    }),
    mergeTargets: dump.refs.filter((r) => r.kind !== "Tag" && branchName(r) === mainName).map((r) => ({ kind: r.kind, name: r.name, branch: mainName, commit: r.commit, workflows: [0] })),
    problems: [{ path: ".travis.yml", message: "did not find expected node content" }],
    defaultBranch: mainName,
  };
  // Runs on main's first parents, newest first, with a mix of outcomes.
  const position = new Map(dump.commits.map((c, i) => [c.id, i]));
  const statuses: CiRun["status"][] = ["Running", "Success", "Failure", "Success", "Cancelled", "Success", "Queued", "Success"];
  const runs: CiRun[] = [];
  let at = main ? position.get(main.commit) : undefined;
  for (let n = 0; at !== undefined && n < statuses.length; n++) {
    const commit = dump.commits[at];
    if (!commit) break;
    runs.push({ provider: "GitHub", workflow: "CI", path: ".github/workflows/ci.yml", commit: commit.id, branch: mainName, event: "push", status: statuses[n] ?? "Success", url: "https://github.com/example/repo/actions/runs/1", created: new Date(Date.now() - n * 3_600_000).toISOString() });
    at = commit.parents[0] === undefined ? undefined : position.get(commit.parents[0]);
  }
  return {
    overview,
    runs: {
      runs,
      providers: [
        { provider: "GitHub", access: { kind: "ok", via: "Cli", runs: runs.length }, hasSavedToken: false, hasCli: true },
        { provider: "CircleCi", access: { kind: "needsToken", message: "Serve un token per leggere le run di questo progetto" }, hasSavedToken: false, hasCli: false },
      ],
    },
  };
}
const ci = fakeCi();

// The updater only runs inside the app; `?updates=1` pretends to be there.
if (new URLSearchParams(location.search).has("updates")) (window as unknown as Record<string, unknown>).isTauri = true;

let shellInstalled = false;

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
  transformCallback: (callback: (message: unknown) => void) => {
    const id = nextCallback++;
    callbacks.set(id, callback);
    return id;
  },
  unregisterCallback: (id: number) => callbacks.delete(id),
  invoke: async (command: string, args: Record<string, unknown>) => {
    switch (command) {
      case "load_commits":
        return load(args as unknown as Parameters<typeof load>[0]);
      case "replay_commits":
        // The history of one commit, keeping the full graph's layout (approximated, as the filter).
        return load({ only: String(args.commitId), onEvent: args.onEvent as { id: number } });
      case "search_commits": {
        const text = String(args.text).toLowerCase();
        await new Promise((resolve) => setTimeout(resolve, 400));
        const ids = dump.commits.filter((c) => c.summary.toLowerCase().includes(text)).map((c) => c.id);
        return { ids, truncated: false, cancelled: false, elapsedMs: 400 };
      }
      case "list_stashes":
        return [];
      case "head_reflog": {
        // The newest commits as HEAD's moves, with two made-up ghosts dropped by a rebase.
        const now = Date.now() / 1000;
        const ghost = (n: number, summary: string): CommitSummary => ({ id: `${n}`.repeat(40).slice(0, 40), summary, author: "Dev", time: now - n * 3600, parents: [] });
        const moves = dump.commits.slice(0, 6).map((commit, n) => ({ action: n === 0 ? "rebase (finish)" : "commit", message: commit.summary, commit, ghost: false }));
        moves.splice(1, 0, { action: "rebase (start)", message: "checkout main", commit: ghost(7, "wip: try another layout"), ghost: true });
        moves.splice(3, 0, { action: "commit (amend)", message: "fix typo", commit: ghost(8, "fix typo in the guide"), ghost: true });
        return moves.map((move, index) => ({ index, ...move, time: now - index * 1800, previous: null, id: move.commit.id }));
      }
      case "plugin:app|version":
        return "0.3.0";
      case "plugin:updater|check":
        // `?updates=1`: a newer release is out.
        return new URLSearchParams(location.search).has("updates")
          ? { rid: 1, currentVersion: "0.3.0", version: "0.4.0", date: "2026-10-20", body: "- Compare two commits\n- Bookmarks\n- Search by date", rawJson: {} }
          : null;
      case "plugin:updater|download_and_install":
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return null;
      case "save_export":
        // Kept for inspection from the console: `__lastExport` is the PNG as base64.
        (window as unknown as Record<string, unknown>).__lastExport = args.base64;
        return `/dev/exports/${String(args.fileName)}`;
      case "take_launch_paths":
        return [];
      case "shell_command_status":
        return { installable: true, installed: shellInstalled, path: "/usr/local/bin/git-sea" };
      case "install_shell_command":
        await new Promise((resolve) => setTimeout(resolve, 800));
        shellInstalled = true;
        return { installable: true, installed: true, path: "/usr/local/bin/git-sea" };
      case "cache_usage":
        return { files: 3, bytes: 24_600_000 };
      case "clear_cache":
        return 3;
      case "pull_requests": {
        // An open request on the newest commit of a branch, and a merged one on a merge commit.
        const branch = dump.refs.find((r) => r.kind === "Branch");
        const merge = dump.commits.find((c) => c.parents.length > 1);
        const base = { author: "ada", url: "https://github.com/example/repo/pull/1", sourceBranch: branch?.name ?? null, targetBranch: "main", updated: null };
        return {
          provider: "GitHub",
          access: { kind: "ok", via: "Anonymous", runs: 2 },
          pulls: [
            { ...base, number: 42, title: "Add the login page", state: "Open", head: branch?.commit ?? null, mergeCommit: null },
            { ...base, number: 41, title: "Draft: try a new layout", state: "Draft", head: branch?.commit ?? null, mergeCommit: null },
            { ...base, number: 17, title: "Merge the feature", state: "Merged", head: merge?.parents[1] ?? null, mergeCommit: merge?.id ?? null },
          ],
        };
      }
      case "repo_web":
        return { name: "GitHub", commitUrl: "https://github.com/example/repo/commit/", issueUrl: "https://github.com/example/repo/issues/", mergeRequestUrl: null, fileUrl: "https://github.com/example/repo/blob/", lineAnchor: "#L" };
      case "list_upstreams":
        // Every local branch tracks the remote branch of the same name, when there is one.
        return dump.refs
          .filter((r) => (r.kind === "Branch" || r.kind === "Head") && dump.refs.some((o) => o.kind === "Remote" && o.name === `origin/${r.name}`))
          .map((r) => ({ branch: r.name, upstream: `origin/${r.name}` }));
      case "commit_details": {
        const commit = dump.commits.find((c) => c.id === args.commitId);
        const person = { name: commit?.author ?? "", email: "dev@example.com", time: commit?.time ?? 0 };
        const files = [
          { path: "src/app.ts", oldPath: null, status: "Modified", additions: 2, deletions: 1, binary: false, submodule: false },
          { path: "src/gone.ts", oldPath: null, status: "Deleted", additions: 0, deletions: 3, binary: false, submodule: false },
          { path: "vendor/lib", oldPath: null, status: "Modified", additions: null, deletions: null, binary: true, submodule: true },
          { path: "assets/logo.svg", oldPath: null, status: "Modified", additions: 1, deletions: 1, binary: false, submodule: false },
        ];
        const coAuthors = (commit?.coAuthors ?? []).map((name) => ({ name, email: "dev@example.com" }));
        return { id: args.commitId, summary: commit?.summary ?? "", body: "", author: person, committer: person, coAuthors, note: null, parents: commit?.parents ?? [], comparedWith: null, files, statsTruncated: false };
      }
      case "submodule_change": {
        // A made-up submodule that moved forward by three commits.
        const time = (dump.commits.find((c) => c.id === args.commitId)?.time ?? 0) as number;
        const added = ["Parse the new config format", "Fix a crash on empty input", "Bump the version to 2.4.0"].map((summary, i) => ({
          id: `${"abcdef0123"[i]}${"9".repeat(39)}`,
          summary,
          author: "Grace Hopper",
          time: time - i * 86_400,
        }));
        return { path: args.path, oldId: "1".repeat(40), newId: added[0]?.id ?? null, repoPath: "/tmp/vendor-lib", missing: false, added, removed: [], truncated: false };
      }
      case "list_worktrees":
        // Made-up worktrees next to the repository: one per branch, one detached and locked, one gone.
        return [
          { path: "/home/dev/src/demo-feature", branch: "feature/search", head: dump.commits[2]?.id ?? null, main: false, bare: false, locked: false, missing: false },
          { path: "/home/dev/src/demo-hotfix", branch: "hotfix/1.2", head: dump.commits[4]?.id ?? null, main: false, bare: false, locked: false, missing: false },
          { path: "/media/usb/demo-review", branch: null, head: dump.commits[5]?.id ?? null, main: false, bare: false, locked: true, missing: false },
          { path: "/home/dev/src/demo-old-spike", branch: "spike/canvas", head: null, main: false, bare: false, locked: false, missing: true },
        ];
      case "submodule_repo":
        return "/tmp/vendor-lib";
      case "commit_signature": {
        // Made-up signatures, picked from the hash: some verified, some not, most unsigned.
        const n = parseInt(String(args.commitId).slice(0, 6), 16) % 5;
        if (n === 0) return { kind: "Ssh", status: "Good", signer: "dev@example.com", key: "SHA256:3q2+7w8n6fKqPz5sV0mYcR1hXo4lT9uJbE2aDgNkWvQ" };
        if (n === 1) return { kind: "Gpg", status: "Untrusted", signer: "Dev <dev@example.com>", key: "4AEE18F83AFDEB23" };
        return { kind: null, status: "Unsigned", signer: null, key: null };
      }
      case "file_activity": {
        // Made-up files: each commit touches two or three of a dozen, picked from its hash.
        const send = callbacks.get((args.onEvent as { id: number }).id);
        const paths = ["README.md", "package.json", "src/app.ts", "src/lib/format.ts", "src/lib/i18n/en.ts", "src/lib/i18n/it.ts", "src/features/graph/draw.ts", "src/features/graph/GraphIndex.ts", "src/features/stats/stats.ts", "src-tauri/src/lib.rs", "src-tauri/src/git/commits.rs", "docs/guide.md"];
        const commits = dump.commits
          .filter((c) => c.parents.length < 2)
          .map((c) => {
            const n = parseInt(c.id.slice(0, 6), 16);
            const files = [...new Set([n % 12, (n >> 4) % 12, (n >> 9) % 7])];
            return { id: c.id, files, added: args.lines ? files.map((f) => (n >> f) % 40) : null, removed: args.lines ? files.map((f) => (n >> (f + 3)) % 25) : null };
          });
        const total = commits.length;
        [0, Math.floor(total / 2)].forEach((done, index) => setTimeout(() => send?.({ index, message: { event: "progress", data: { done, total } } }), 200 * index));
        setTimeout(() => send?.({ index: 2, message: { event: "done", data: { paths, commits } } }), 600);
        return null;
      }
      case "cleanup_report": {
        await new Promise((resolve) => setTimeout(resolve, 600));
        const remote = dump.refs.filter((r) => r.kind === "Remote").slice(0, 2);
        const local = dump.refs.filter((r) => r.kind === "Branch").slice(0, 2);
        const ref = (r: RefLabel) => ({ name: r.name, commit: r.commit });
        return { goneRemote: remote.map(ref), goneUpstream: [], noUpstream: local.map(ref), merged: local.slice(0, 1).map(ref), errors: [] };
      }
      case "list_files": {
        // A small tree whose contents change a little from commit to commit.
        await new Promise((resolve) => setTimeout(resolve, 150));
        const odd = String(args.commitId).charCodeAt(0) % 2 === 1;
        const paths = ["README.md", "package.json", "src/app.ts", "src/lib/format.ts", "src/lib/format.test.ts", "src/features/graph/draw.ts", "src/features/graph/GraphIndex.ts", "docs/guide.md", ...(odd ? ["src/gone.ts"] : [])];
        const files: Array<{ path: string; kind: string }> = paths.map((path) => ({ path, kind: "File" }));
        files.push({ path: "assets/logo.svg", kind: "File" }, { path: "scripts/release.sh", kind: "Executable" }, { path: "vendor/lib", kind: "Submodule" }, { path: "LICENSE", kind: "Symlink" });
        return files.sort((a, b) => (a.path < b.path ? -1 : 1));
      }
      case "file_content": {
        const path = String(args.path);
        if (path === "vendor/lib") return { path, kind: "Submodule", size: 0, binary: false, tooLarge: false, lfsSize: null, lines: [String(args.commitId)] };
        if (path === "assets/logo.svg") return { path, kind: "File", size: LOGO[1]?.length ?? 0, binary: false, tooLarge: false, lfsSize: null, image: logoImage(1), lines: [LOGO[1] ?? ""] };
        if (path === "LICENSE") return { path, kind: "Symlink", size: 11, binary: false, tooLarge: false, lfsSize: null, lines: ["LICENSE-MIT"] };
        const lines = Array.from({ length: 40 }, (_, i) => (i % 8 === 0 ? `// ${path}, part ${i / 8 + 1}` : `export const value${i} = ${i} * 2;`));
        return { path, kind: path.endsWith(".sh") ? "Executable" : "File", size: lines.join("\n").length, binary: false, tooLarge: false, lfsSize: null, lines };
      }
      case "file_diff":
        if (args.path === "assets/logo.svg") {
          return {
            path: args.path,
            binary: false,
            tooLarge: false,
            truncated: false,
            lfs: null,
            images: { old: logoImage(0), new: logoImage(1) },
            hunks: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [
              { kind: "Del", oldNo: 1, newNo: null, text: LOGO[0] },
              { kind: "Add", oldNo: null, newNo: 1, text: LOGO[1] },
            ] }],
          };
        }
        return {
          path: args.path,
          binary: false,
          tooLarge: false,
          truncated: false,
          lfs: null,
          hunks: [{ oldStart: 1, oldLines: 5, newStart: 1, newLines: 6, lines: [
            { kind: "Context", oldNo: 1, newNo: 1, text: "const a = 1;" },
            ...TOTAL.map((text, i) => ({ kind: "Del", oldNo: 2 + i, newNo: null, text })),
            { kind: "Del", oldNo: 5, newNo: null, text: "const b = 2;" },
            { kind: "Add", oldNo: null, newNo: 2, text: "const b = 3;" },
            { kind: "Add", oldNo: null, newNo: 3, text: "export { a, b };" },
            ...TOTAL.map((text, i) => ({ kind: "Add", oldNo: null, newNo: 4 + i, text })),
          ] }],
        };
      case "moved_lines":
        // The `total` function of every fake diff moves from lines 2-4 to lines 4-6 of src/app.ts.
        return [{
          path: "src/app.ts",
          removed: TOTAL.map((_, i) => ({ no: 2 + i, otherPath: "src/app.ts", otherNo: 4 + i, blockStart: i === 0 })),
          added: TOTAL.map((_, i) => ({ no: 4 + i, otherPath: "src/app.ts", otherNo: 2 + i, blockStart: i === 0 })),
        }];
      case "blame_file": {
        // A few commits of the dump, each owning a run of lines; the shown commit owns the last run.
        await new Promise((resolve) => setTimeout(resolve, 300));
        const picked = [...dump.commits.slice(-3), ...dump.commits.filter((c) => c.id === args.commitId)];
        const lines = Array.from({ length: 24 }, (_, i) => (i % 6 === 0 ? `// section ${i / 6 + 1}` : `export const value${i} = ${i} * 2;`));
        const hunks = picked.map((c, n) => ({ start: n * 6, len: 6, commit: c.id, sourceLine: n * 6 + 1, sourcePath: n === 0 ? "src/old-app.ts" : null }));
        const commits = [...new Map(picked.map((c) => [c.id, { id: c.id, summary: c.summary, author: c.author, time: c.time }])).values()];
        return { path: args.path, binary: false, tooLarge: false, lines, hunks, commits };
      }
      case "line_history": {
        // The last commits of the dump, each changing one of the picked lines.
        await new Promise((resolve) => setTimeout(resolve, 300));
        const start = Number(args.start);
        const changes = dump.commits.slice(-3).reverse().map((c, n) => ({
          commit: { id: c.id, summary: c.summary, author: c.author, time: c.time },
          diff: {
            path: n === 2 ? "src/old-app.ts" : args.path,
            binary: false,
            tooLarge: false,
            truncated: false,
            lfs: null,
            hunks: [{ oldStart: start, oldLines: 2, newStart: start, newLines: 2, lines: [
              { kind: "Del", oldNo: start, newNo: null, text: `export const value${start} = ${start - n};` },
              { kind: "Add", oldNo: null, newNo: start, text: `export const value${start} = ${start} * 2;` },
              { kind: "Context", oldNo: start + 1, newNo: start + 1, text: `export const value${start + 1} = ${start + 1} * 2;` },
            ] }],
          },
        }));
        return { changes, truncated: false };
      }
      case "ci_overview":
        return ci.overview;
      case "ci_runs":
        await new Promise((resolve) => setTimeout(resolve, 300));
        return ci.runs;
      case "editors_status":
        return { installed: ["VsCode", "Zed"], auto: "VsCode" };
      case "open_in_editor":
        return null;
      case "close_repo":
      case "plugin:event|unlisten":
        return null;
      case "plugin:event|listen":
        return nextCallback++;
      default:
        return null;
    }
  },
};

// Read by `unlisten` when a component that listens for events unmounts.
(window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };

initTheme();
initLanguage();
const head = dump.refs.find((r) => r.kind === "Head");
// `?tabs=3`: more tabs on the same data, for trying out the tab bar.
const tabCount = Math.max(1, Number(new URLSearchParams(location.search).get("tabs") ?? 1));
for (let n = 1; n <= tabCount; n++) {
  useTabs.getState().addTab({
    sessionId: `s${n}`,
    name: n === 1 ? name : `${name}-${n}`,
    path: `/dev/${name}${n === 1 ? "" : `-${n}`}`,
    head: head ? { kind: "Branch", name: head.name, commit: head.commit } : { kind: "Unborn", name: "main" },
    refCount: dump.refs.length,
    isBare: false,
  });
}
// `?split=1` (with `?tabs=2` or more): the first two tabs in a split view.
if (tabCount > 1 && new URLSearchParams(location.search).has("split")) {
  useTabs.getState().activate("s1");
  useTabs.getState().openSplit("s2");
}

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
