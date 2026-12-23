# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

git-sea is a Git history viewer for macOS, Linux and Windows built with Tauri 2: a Rust backend (`src-tauri/`, using `gix`) and a React 19 + TypeScript + Vite frontend (`src/`). It never writes to repositories, with one exception: a background `git fetch --all` (`src-tauri/src/git/fetch.rs`) that updates remote refs, and that a setting turns off (`src/lib/autoFetch.ts`). It can start the user's editor on a file of the working copy (`src-tauri/src/editor.rs`, `open_in_editor`), but never edits files itself.

The proposed features are GitHub issues labelled `enhancement`, in English; discarded ones are closed as not planned, with the reason. Close an issue with the commit or PR that does it (`Closes #N`). There is no backlog file in the repository.

## Commands

```sh
pnpm install
pnpm tauri dev            # run the app (Vite on fixed port 1420)
pnpm tauri build          # release build
pnpm build                # frontend typecheck (tsc) + vite build

pnpm test                                  # all frontend tests (Vitest, src/**/*.test.ts and scripts/**/*.test.mjs)
pnpm vitest run src/features/graph/flow.test.ts   # one test file
pnpm vitest run -t "test name"             # tests whose name matches

cd src-tauri
cargo test                     # all Rust tests (unit + integration in tests/)
cargo test --test commits      # one integration test file
cargo test export_bindings     # regenerate src/lib/bindings.ts without launching the app
cargo fmt && cargo clippy -- -D warnings   # must both be clean
```

The Rust integration tests build fixture repositories by running the shell scripts in `src-tauri/tests/fixtures/` in temporary directories.

## Architecture

**Typed IPC via tauri-specta.** Every command is registered in `specta_builder()` in `src-tauri/src/lib.rs` and implemented in `src-tauri/src/commands/mod.rs`. `src/lib/bindings.ts` is generated: debug builds and `cargo test export_bindings` rewrite it. Don't edit it by hand. Command types on the frontend come only from this file. Specta rejects `i64`/`u64`, so timestamps use `#[specta(type = f64)]`.

**Per-tab sessions.** `open_repo` creates a `RepoSession` (`src-tauri/src/session.rs`) and returns its id. The session holds the `gix` handle, the `.git` and working-copy watchers and the background fetcher, and every later command takes that id. Loads and searches use generation counters: starting a new load or search cancels the one already running on that session. The backend tells the frontend about changes through events (`repo-changed`, `worktree-changed`, `fetch-changed`, and `menu` from the native menu), with the session id as payload. Repositories asked for from a terminal or the system (`git-sea <path>`, a second launch through `tauri-plugin-single-instance`, macOS open events) wait in `launch.rs` until the frontend takes them with `take_launch_paths`; `open-paths` says there are some.

**Graph layout lives in Rust.** `git/commits.rs` walks the commits in topological order (`gix::traverse::commit::topo`) and `graph/lanes.rs` assigns lanes incrementally. The commits stream to the frontend in chunks through a `tauri::ipc::Channel` (a small first chunk, then `CHUNK_SIZE` chunks). `cache/` stores the finished layout on disk (postcard), keyed by a fingerprint of all refs.

**Frontend views are projections of `GraphIndex`.** `useCommitStream` collects the streamed rows into a mutable `GraphIndex` (`src/features/graph/GraphIndex.ts`) and bumps a `version` number on each change. The views read from this index:
- graph canvas (`features/graph/`): x = topological column, y = lane
- compressed topology (`compress.ts`): folds linear runs into single nodes
- first-parent view (`firstParent.ts`): only the first-parent chain of HEAD, with its own lanes (`lanes.ts`, the backend's lane rules in TypeScript); each merge hides the commits it brought in until it is opened
- timeline (`features/timeline/layout.ts`)
- minimap
- statistics (`features/stats/`): DOM and SVG, not canvas; pure counts in `stats.ts`, hotspots in `hotspots.ts` from the files each commit changed (`file_activity`, `git/activity.rs`, kept per session; lines added and removed only when asked for, being much slower)

The canvas views are drawn on Canvas 2D by imperative controller classes (`GraphController`, `TimelineController`) that live outside React's render cycle. React components only mount them and pass callbacks. Drawing is in `draw.ts`. View math (pan, zoom, fit, clamp), hit testing, morph and arrival animations, and "unseen commits" are separate pure modules with their own `.test.ts`, so new logic should be kept testable the same way. The graph has levels of detail (card, tile, dot) and only draws the visible columns. `features/files/` browses the whole tree of the selected commit in the details panel (`list_files`/`file_content` in `git/tree.rs`, with tree building and fuzzy file search in the pure `tree.ts`). Diffs mark moved lines (like `git diff --color-moved`): `git/moved.rs` finds them once for a whole change, across its files (`moved_lines`), and `features/details/moves.ts` maps them onto a file's diff. Images (PNG, JPEG, GIF, WebP, SVG) show as pictures in the diff, side by side, and in the file browser (`git/image.rs` recognises them by their bytes and sends them as `data:` URLs in `FileDiff::images` and `FileContent::image`; the pure `features/details/imageDiff.ts` words them); an SVG keeps its text diff under them. A changed submodule shows, instead of a diff, its commits between the old and the new pointer, read from its local repository only (`git/submodule.rs`, `submodule_change`; the pure `features/details/submodule.ts` words the move); `submodule_repo` finds its repository so the details and the file browser can open it in a new tab. The sidebar lists the repository's other worktrees (`git/worktrees.rs`, `list_worktrees`, like `git worktree list` without the open one; the pure `features/sidebar/worktrees.ts` labels them), each opening in a new tab; the `.git` watcher reports `worktrees/<id>/HEAD` too, so the list follows `git worktree add`/`remove`. Files open in the user's editor, as they are now in the working copy, from the details, the local changes and the file browser, and at the selected line from the blame (`editor.rs`: VS Code, Cursor, Zed, Sublime Text, VSCodium, the system's app or a custom command, picked in the settings; `features/editor/`, with the pure `editor.ts`). System notifications (off by default, `tauri-plugin-notification`) tell, while the app is not in front, that a background fetch moved the upstream of a local branch (`FetchState::new_commits`, worked out in `git/fetch.rs`) or that CI failed on HEAD's branch (`features/notifications/`, with the pure `notices.ts`). `features/onboarding/` is the welcome tour: it opens by itself only at the first launch (not for people whose tabs store already exists), and again from the palette or the settings. `features/sea/` is a decorative fish layer behind the graph, with pure simulation in `sea.ts`, drawing in `SeaLayer.ts` and on/off state in `src/lib/sea.ts`.

**State.** Zustand stores (tabs, palette, sea, and per repository the bookmarks and the saved searches of `features/saved/`, each a search text with its branch filter, applied from the sidebar and the palette) plus TanStack Query for command data (details, diffs, stashes, worktree). Styling uses plain CSS tokens in `src/styles/tokens.css` and CSS Modules. Canvas colors are read from the CSS tokens (`palette.ts`) and re-read on `THEME_CHANGED`. High contrast is a separate setting (`data-contrast`, set by `lib/theme.ts`, which follows `prefers-contrast: more` in "system"), with its own token blocks for the light and the dark theme. The canvases are not readable by screen readers, so each canvas view also renders `CommitAnnouncer`: a visually hidden live list that reads the selected commit aloud (pure text in `graph/announce.ts`).

## Dev-only pages

These pages are not part of the app build. Their data goes in `public/dev-data/`, which git ignores.

- `app.html`: the whole app in a plain browser with a fake backend that serves a graph dump (`?data=<name>`).
- `bench.html`: graph rendering profiler. Generate its data with `cargo run --release --example bench_walk -- <repo> <rev|-> public/dev-data/<file>.json`.
- `panel.html`: the details panel with real backend data (`cargo run --example dump_commit -- <repo> "<summary>" public/dev-data/commit.json`).
- `shell.html`: the tabs and sidebar with real data.

Outside Tauri, `getCurrentWebview()` throws synchronously, so calls to it are wrapped in try/catch.

## Platforms

macOS is the main target; Linux and Windows are built and released too. Platform differences live in a few places: `src-tauri/tauri.linux.conf.json` and `tauri.windows.conf.json` (opaque window with system decorations instead of the transparent overlay title bar), `#[cfg(target_os = ...)]` in `lib.rs` (vibrancy, native menu) and `ci/auth.rs` (Keychain on macOS, Secret Service on Linux, Credential Manager on Windows), `src-tauri/src/process.rs` (finding and running `git`/`gh`/`glab`, the browser and the editor; always go through it so programs get `.exe` and no console window on Windows), and `src/lib/platform.ts` on the frontend (`hasModKey`/`modShortcut` for ⌘ vs Ctrl, `data-platform` on `<html>` for the CSS). Use those helpers for new shortcuts instead of checking `metaKey`, and `isViewKey` (`src/lib/viewKeys.ts`) for single-key ones, which must do nothing while typing or under a dialog. `.github/workflows/ci.yml` runs lint and tests on all three platforms. `.github/workflows/bench.yml` runs `bench_walk` on Git's own history when the backend changes, built before and after the change on the same runner; `scripts/bench/compare.mjs` puts the timings in the job summary and warns about slowdowns. `act` (see `.actrc`) can run the Ubuntu jobs locally; it cannot run the macOS or Windows ones.

## Languages

The UI is in English and Italian, and accepts community translations (see `TRANSLATING.md`). Every user-visible text goes through `src/lib/i18n/`: `en.ts` is the reference (its type is `Messages`), `it.ts` must have the same keys, which `tsc` and `messages.test.ts` check, and other languages are typed `Translation` (any text may be missing and falls back to English, through `withFallback` in `translation.ts`). The list of languages, with their native names and `Intl` locales, is `LANGUAGES` in `languages.ts`; nothing else needs to change to add one. When you add or change an English text, add the Italian one and leave other languages alone. `pnpm i18n:status` shows how much of each language is translated. Components read texts with `useT()` (named `m` by convention, since `t` is often a loop variable); code outside React, like canvas tooltips and pure helpers, uses `t()` or takes `m: Messages = t()` as its last parameter so tests can pass a language. Dates and numbers go through the helpers in `lib/format.ts` (`formatDateTime`, `formatAgo`, `formatCount`, `dateFormatter`), which follow the UI locale. The choice ("system", "en", "it") is persisted; "system" uses the locale the backend reads with `sys-locale`. The backend's own texts (native menu, CI and fetch messages) use `i18n::tr(en, it)` in `src-tauri/src/i18n.rs`; the frontend keeps it in step with the `set_language` command, which also rebuilds the menu. The backend has English and Italian only: `backendLanguageOf` sends English for any other UI language.

## Conventions

- Rust: errors are typed with `thiserror` (`AppError` in `error.rs`), and there is no `unwrap()` outside tests.
- TypeScript: `strict` is on and `any` is not allowed.
- Unit tests cover all of `graph/`, and Rust fixtures come from the scripts in `tests/fixtures/`.
- Commits follow Conventional Commits.
- Code and comments are in English, and communication with the user is in Italian.
- New dependencies can be added without asking, but each one must be mentioned with the reason for it.
- `CONTRIBUTING.md` is the contributors' version of this file: keep the two in step.
- Release commits regenerate `CHANGELOG.md` with `npx git-cliff -o CHANGELOG.md` (`cliff.toml`); the release workflow writes the release notes the same way.
- A full `cargo update` mixes `gix` sub-crate versions and breaks the build: update crates one by one with `cargo update -p`.

## Technical notes

- Authors go through `.mailmap` (`git/mailmap.rs`) wherever the backend reads them; the mailmap is part of the cache fingerprint.
- `gix` needs the `sha1` feature (with `max-performance-safe`). Its open errors are opaque, so "not a repository" is detected first by checking for `.git` (or `HEAD` + `objects/` for bare repos).
- A session's repository comes from `RepoSession::repo()`, never from a handle kept aside: it is opened again when `.git/config` changes (gix reads the configuration only when opening), and in a shallow clone its history ends at the boundary (`git/shallow.rs`), where the parents were never downloaded.
- Tokens saved for GitHub and GitLab belong to one server (`ci/auth.rs`, `account`): the host comes from the repository's remote, so a token must never be sent to a host it was not saved for.
- Topological order comes from `gix::traverse::commit::topo::Builder`, not `gix::revision::walk::Sorting`. `build()` first visits everything to count in-degrees; the 64 MB object cache keeps it fast.
- `data-tauri-drag-region` applies only to the element itself, so non-interactive children of the title bar have `pointer-events: none`. Window dragging needs the `core:window:allow-start-dragging` and `allow-internal-toggle-maximize` permissions.
