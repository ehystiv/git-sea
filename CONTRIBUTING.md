# Contributing to git-sea

Thanks for your interest. Bug reports, ideas and pull requests are all welcome.

## Before you start

- For a bug, open an [issue](https://github.com/ehystiv/git-sea/issues/new/choose) with the version and your system.
- For a feature, open an issue first, so we can agree on it before you write code. The planned ones are the [issues labelled `enhancement`](https://github.com/ehystiv/git-sea/issues?q=is%3Aissue+is%3Aopen+label%3Aenhancement); [`good first issue`](https://github.com/ehystiv/git-sea/labels/good%20first%20issue) marks the smaller ones.
- git-sea stays read-only: it shows the history and never changes the repository. Features that commit, rebase or check out are out of scope.
- Security problems go through a [private report](https://github.com/ehystiv/git-sea/security/advisories/new), not an issue.

## Setup

You need Rust (stable), Node.js 22 and pnpm 10, plus the system packages of the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform (Xcode Command Line Tools on macOS, WebKitGTK on Linux, the C++ Build Tools and WebView2 on Windows).

```sh
pnpm install
pnpm tauri dev            # run the app (Vite on port 1420)
```

## Checks

Run these before opening a pull request; the CI runs the same ones on macOS, Linux and Windows.

```sh
pnpm build                # TypeScript typecheck + Vite build
pnpm test                 # frontend tests (Vitest)

cd src-tauri
cargo fmt --check
cargo clippy -- -D warnings
cargo test                # unit and integration tests
```

One test file: `pnpm vitest run src/features/graph/flow.test.ts` or `cargo test --test commits`.

When a pull request touches the backend, the Benchmark workflow (`.github/workflows/bench.yml`) times the commit walk, the layout and the cache on Git's own history, before and after the change. The table is in the summary of the run. A slowdown is only a warning: the runners are noisy, so run it again before looking for the cause. To time a repository of yours: `cargo run --release --example bench_walk -- <repo>` in `src-tauri/`.

## How the code is organised

- **Backend** (`src-tauri/`, Rust): repository access with [`gix`](https://github.com/GitoxideLabs/gitoxide), the topological walk (`git/commits.rs`), lane layout (`graph/lanes.rs`), the on-disk layout cache (`cache/`), file watchers, the background fetch (and which followed branches it moved, for the system notifications), the CI providers, and starting the user's editor on a file of the working copy (`editor.rs`).
- **Commands**: every command is registered in `specta_builder()` in `src-tauri/src/lib.rs` and implemented in `src-tauri/src/commands/mod.rs`. `src/lib/bindings.ts` is generated from them: don't edit it by hand. Debug builds and `cargo test export_bindings` rewrite it.
- **Sessions**: each tab opens a `RepoSession` (`session.rs`), and every command takes its id and gets the repository from `RepoSession::repo()`, which follows changes to `.git/config` and ends the history of a shallow clone at its boundary (`git/shallow.rs`). The backend tells the frontend about changes through events (`repo-changed`, `worktree-changed`, `fetch-changed`).
- **Frontend** (`src/`, React 19 + TypeScript): the commits stream into a `GraphIndex` (`features/graph/GraphIndex.ts`), and every view is a projection of it (the compressed topology and the first-parent view lay out a part of it again). The canvas views are drawn on Canvas 2D by controller classes outside React's render cycle; view math, hit testing and animations are pure modules with their own tests.
- **State**: Zustand stores for app state, TanStack Query for command data. Styling is plain CSS with tokens (`src/styles/tokens.css`, with high-contrast blocks for both themes) and CSS Modules. The canvases have a hidden live list for screen readers (`CommitAnnouncer`, text in `graph/announce.ts`).

## Conventions

- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org): `feat(graph): …`, `fix(stats): …`. The changelog and the release notes are generated from them.
- **Rust**: errors are typed with `thiserror` (`AppError`), and there is no `unwrap()` outside tests.
- **TypeScript**: `strict` is on and `any` is not allowed.
- **Tests**: new logic goes in pure modules with a `.test.ts` next to them. Rust integration tests build fixture repositories from the scripts in `src-tauri/tests/fixtures/`.
- **Texts**: the UI is in English and Italian. Every visible text goes in `src/lib/i18n/en.ts` and `it.ts`, with the same keys. If you don't speak Italian, add the English text to both and say so in the pull request. To add a whole language, see [`TRANSLATING.md`](TRANSLATING.md).
- **Platforms**: use the helpers in `src/lib/platform.ts` for shortcuts (⌘ vs Ctrl), `isViewKey` in `src/lib/viewKeys.ts` for single-key ones, and `src-tauri/src/process.rs` to run programs.
- **Dependencies**: say in the pull request why a new one is needed.

## Releases

The maintainer bumps the version in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and `package.json`. A push to `main` with a version that has no tag yet builds and publishes the release, with notes generated by [git-cliff](https://git-cliff.org) (`cliff.toml`). Regenerate `CHANGELOG.md` in the release commit with `npx git-cliff -o CHANGELOG.md`.

## License

By contributing, you agree that your contributions are dual licensed under the [MIT](LICENSE-MIT) and [Apache 2.0](LICENSE-APACHE) licenses, like the rest of the project.
