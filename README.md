<p align="center"><img src="src-tauri/icons/logo.svg" width="160" alt="git-sea logo"></p>

# git-sea

<p align="center">
  <a href="https://github.com/ehystiv/git-sea/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/ehystiv/git-sea/ci.yml?branch=main&label=CI" alt="CI"></a>
  <a href="https://github.com/ehystiv/git-sea/releases/latest"><img src="https://img.shields.io/github/v/release/ehystiv/git-sea" alt="Latest release"></a>
  <a href="https://github.com/ehystiv/git-sea/releases"><img src="https://img.shields.io/github/downloads/ehystiv/git-sea/total" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey" alt="Platforms: macOS, Linux, Windows">
  <a href="#license"><img src="https://img.shields.io/badge/license-MIT%20OR%20Apache--2.0-blue" alt="License: MIT OR Apache-2.0"></a>
  <a href="https://ko-fi.com/ehystiv"><img src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=ko-fi&logoColor=white" alt="Support on Ko-fi"></a>
</p>

A read-only Git history viewer for macOS, Linux and Windows, built to make the commit graph easy to understand: where branches go, how they merge, and what the commit tree looks like.

It takes inspiration from GitKraken, with a denser, modern UI (Linear / Raycast style) and an n8n-style node canvas for the graph. It never writes to your repositories, except for an optional background `git fetch` that updates the remote branches.

![The commit graph of git-sea, with feature branches merging into main](docs/screenshot-graph.png)

<details>
<summary>Statistics view</summary>

![Statistics: commits, authors, activity calendar and hours](docs/screenshot-stats.png)

</details>

## Features

- **Node-canvas graph**: commits flow left to right (oldest to HEAD) on a dotted canvas with pan, zoom, pinch and "fit". Nodes show a commit-type icon (Conventional Commits), label, hash and ref badges; edges are colored per lane.
- **Five views of one history**: the graph, a compressed topology that folds linear runs, a timeline on real dates, a plain list, and statistics. A minimap shows the whole history.
- **Fast on large repos**: the topological walk and lane layout run in Rust and stream to the UI in chunks. On `nodejs/node` (~49k commits) the first rows appear in ~300 ms, and a cached reopen takes ~13 ms.
- **Search with filters**: `author:`, `path:` (following renames), `diff:` (like `git log -S`), `after:`/`before:`, `type:`/`scope:`, regular expressions.
- **Commit details and diffs**: metadata, co-authors, the release and branches that hold the commit, its pull request, changed files with rename detection, unified or split diffs with syntax highlighting, and blame.
- **File browser**: the whole tree of any commit, with fuzzy file search.
- **Compare** two commits, branches or tags, as two trees or from the common base (`git diff a...b`).
- **Statistics**: authors, activity calendar, releases and what is not released yet, commit types, most changed files and directories.
- **CI and pull requests** from GitHub and GitLab, on the graph and in the sidebar.
- **Sidebar**: branches, remotes, tags, stashes, bookmarks, pull requests, and refs worth cleaning up.
- **Tabs and split view**: several repositories at once, two side by side, and recent repositories.
- **Live updates**: file watchers reload the graph when refs or the working copy change, keeping your position and selection.
- **Background fetch** of the remote branches every 3 minutes; it can be turned off in Settings.
- **Keyboard-first**: `⌘K` opens the command palette, `j`/`k` next/previous commit, `h`/`l` parent/child, `/` search, `1`–`4` views (Ctrl instead of ⌘ on Linux and Windows). See the [guide](https://git-sea.ehystiv.dev/guide.html) for all of them.
- **Images and replays**: export the graph as an image, or replay how the history grew as a GIF or video.
- **Light and dark themes**, following the system setting, with sidebar vibrancy on macOS.
- **Automatic updates**, signed, which can be turned off in Settings.
- **English and Italian**, following the system language.
- **Private**: no telemetry. See [SECURITY.md](SECURITY.md) for everything the app touches.

## Install

Download the latest release for your system from the [releases page](https://github.com/ehystiv/git-sea/releases/latest):

- **macOS** (Apple silicon and Intel): the `.dmg`. The app is not notarized yet: on first launch macOS blocks it. Open **System Settings → Privacy & Security** and choose **Open Anyway**, or run `xattr -dr com.apple.quarantine /Applications/git-sea.app`.
- **Linux** (x86_64): the `.deb`, the `.rpm` or the `.AppImage`.
- **Windows** (x64): the `-setup.exe` or the `.msi`. The installer is not signed yet, so SmartScreen may stop it: choose **More info**, then **Run anyway**.

The app then updates itself.

## Stack

| Layer | Tech |
|---|---|
| Shell | [Tauri 2](https://tauri.app) |
| Git engine | [`gix`](https://github.com/GitoxideLabs/gitoxide) (gitoxide), read-only |
| Backend | Rust: `notify` (watcher), `postcard` (cache), `tauri-specta` (typed bindings), `thiserror`, `tracing` |
| Frontend | React 19, TypeScript, Vite |
| State and data | Zustand, TanStack Query, TanStack Virtual |
| Diff highlighting | Shiki |
| Styling | Plain CSS with tokens on `:root` and CSS Modules |

## Getting started

### Prerequisites

- macOS, Linux or Windows
- [Rust](https://rustup.rs) (stable)
- Node.js and [pnpm](https://pnpm.io)
- macOS: Xcode Command Line Tools
- Linux: the WebKitGTK development packages listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/#linux) (on Debian/Ubuntu: `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf`)
- Windows: the Microsoft C++ Build Tools and WebView2, see the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/#windows)

### Run

```sh
pnpm install
pnpm tauri dev
```

### Build

Release builds also produce signed update archives, so they need the updater's private key (its public half is in `src-tauri/tauri.conf.json`):

```sh
TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/git-sea.key" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="" pnpm tauri build
```

The release workflow reads the same key from the `TAURI_SIGNING_PRIVATE_KEY` secret.

### Test

```sh
# Frontend (Vitest)
pnpm test

# Backend (Rust)
cd src-tauri && cargo test
```

The Rust integration tests build fixture repositories from the shell scripts in `src-tauri/tests/fixtures/`.

### Run the CI locally

The workflows can be run with [act](https://nektosact.com/) (`.actrc` picks the Ubuntu images). act runs jobs in Linux containers, so only the Ubuntu variants run locally; the macOS and Windows ones are skipped and run on GitHub.

```sh
act push -W .github/workflows/ci.yml -j check --matrix platform:ubuntu-22.04
```

## Project structure

`src-tauri/` holds the Rust backend (repository access with `gix`, lane layout, cache, watchers) and `src/` the React frontend (canvas views, panels, stores). All graph logic lives in Rust: the frontend receives rows that are already laid out and only renders them. [`CONTRIBUTING.md`](CONTRIBUTING.md) describes the architecture in more detail.

## Development tools

These pages are for development only and are not part of the app build:

- `app.html`: the whole app in a plain browser with a fake backend that serves a graph dump (`?data=<name>`).
- `bench.html`: graph rendering profiler. Generate data with `cargo run --release --example bench_walk -- <repo> <rev|-> public/dev-data/<file>.json`.
- `panel.html`: details panel with real backend data (`cargo run --example dump_commit -- <repo> "<summary>" public/dev-data/commit.json`).
- `shell.html`: tabs and sidebar with real data.
- `mockup/`: the static HTML/CSS mockup the UI was designed from.

`public/dev-data/` is ignored by git.

## Translations

git-sea is in English and Italian. To translate it into your language, read [TRANSLATING.md](TRANSLATING.md).

## Roadmap

The planned features are the [open issues labelled `enhancement`](https://github.com/ehystiv/git-sea/issues?q=is%3Aissue+is%3Aopen+label%3Aenhancement); the ones marked [`good first issue`](https://github.com/ehystiv/git-sea/labels/good%20first%20issue) are a good place to start. New ideas and bug reports are welcome too. [`CHANGELOG.md`](CHANGELOG.md) lists what each release brought.

## Contributing

Bug reports, ideas and pull requests are welcome. [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to build, test and find your way in the code.

## Support

git-sea is free and made in spare time. If it helps you, you can [buy me a coffee on Ko-fi](https://ko-fi.com/ehystiv).

## License

Licensed under either of [Apache License, Version 2.0](LICENSE-APACHE) or [MIT license](LICENSE-MIT), at your option.

Unless you explicitly state otherwise, any contribution intentionally submitted for inclusion in git-sea by you, as defined in the Apache-2.0 license, shall be dual licensed as above, without any additional terms or conditions.
