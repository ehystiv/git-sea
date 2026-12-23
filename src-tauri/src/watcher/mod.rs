//! Tells the app when a repository's refs change, so the graph can be refreshed, and when its
//! working copy changes, so the local changes can be counted again (and the graph refreshed when
//! the change is to `.mailmap`, which names the authors).

use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};

/// Changes closer together than this count as one (a commit or a fetch touches several files).
const QUIET: Duration = Duration::from_millis(300);
/// Changes that never settle (a build writing files) are reported at least this often.
const MAX_WAIT: Duration = Duration::from_secs(3);
/// Kind of change, beside the one a watcher is for: `.mailmap` was touched.
const MAILMAP: u8 = 2;

/// Watching stops when this is dropped.
pub struct RepoWatcher {
    _watcher: RecommendedWatcher,
}

impl RepoWatcher {
    /// Watches `git_dir` (and `common_dir`, which differs for a linked worktree) and calls
    /// `on_change` once changes to what `is_ref_path` accepts have settled.
    /// The callback runs on a background thread.
    pub fn start(
        git_dir: &Path,
        common_dir: &Path,
        on_change: impl Fn() + Send + 'static,
    ) -> notify::Result<Self> {
        let mut roots: Vec<PathBuf> = [git_dir, common_dir].iter().map(|d| real(d)).collect();
        roots.dedup();
        let filter_roots = roots.clone();
        Self::watch(
            roots,
            move |path| u8::from(is_ref_path(path, &filter_roots)),
            move |_| on_change(),
        )
    }

    /// Watches the working copy `workdir` and calls `on_change` once changes to its files, or to
    /// the index in `git_dir` (staging), have settled. Ignored files count too: telling them
    /// apart would cost more than counting the changes again. `on_mailmap` is called too when
    /// `.mailmap` at the top of the working copy is among the changes.
    pub fn start_worktree(
        workdir: &Path,
        git_dir: &Path,
        on_change: impl Fn() + Send + 'static,
        on_mailmap: impl Fn() + Send + 'static,
    ) -> notify::Result<Self> {
        let (workdir, git_dir) = (real(workdir), real(git_dir));
        // A linked worktree keeps its index outside its files, in `.git/worktrees/<name>`.
        let mut roots = vec![workdir.clone()];
        if !git_dir.starts_with(&workdir) {
            roots.push(git_dir.clone());
        }
        let mailmap = workdir.join(".mailmap");
        Self::watch(
            roots,
            move |path| {
                let mut kinds = u8::from(is_worktree_path(path, &workdir, &git_dir));
                if path == mailmap {
                    kinds |= MAILMAP;
                }
                kinds
            },
            move |kinds| {
                on_change();
                if kinds & MAILMAP != 0 {
                    on_mailmap();
                }
            },
        )
    }

    /// `relevant` sorts each changed path into kinds, as bits (0 for noise); `on_change` gets the
    /// kinds of all the changes that settled together.
    fn watch(
        roots: Vec<PathBuf>,
        relevant: impl Fn(&Path) -> u8 + Send + 'static,
        on_change: impl Fn(u8) + Send + 'static,
    ) -> notify::Result<Self> {
        let (tx, rx) = mpsc::channel::<u8>();
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
                let Ok(event) = event else { return };
                if !is_change(&event.kind) {
                    return;
                }
                let kinds = event
                    .paths
                    .iter()
                    .fold(0, |kinds, path| kinds | relevant(path));
                if kinds != 0 {
                    let _ = tx.send(kinds);
                }
            })?;
        for root in &roots {
            watcher.watch(root, RecursiveMode::Recursive)?;
        }

        thread::spawn(move || {
            // Ends when the watcher, which owns the sender, is dropped.
            while let Ok(mut kinds) = rx.recv() {
                let first = Instant::now();
                while first.elapsed() < MAX_WAIT {
                    match rx.recv_timeout(QUIET) {
                        Ok(more) => kinds |= more,
                        Err(RecvTimeoutError::Timeout) => break,
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                }
                on_change(kinds);
            }
        });

        Ok(Self { _watcher: watcher })
    }
}

/// Events report real paths (macOS: /private/var, not /var), so compare against those.
fn real(dir: &Path) -> PathBuf {
    dir.canonicalize().unwrap_or_else(|_| dir.to_path_buf())
}

/// Whether an event can be a change. On Linux inotify also reports files being opened and closed
/// (`Access`): git, and the app itself while counting the local changes, read `HEAD`, refs and
/// working-copy files all the time, which would otherwise look like changes.
pub fn is_change(kind: &EventKind) -> bool {
    !kind.is_access()
}

/// Whether a changed path can change the local changes: any file of the working copy, or the
/// index. The rest of the git directory (objects, logs, lock files) is noise; refs are reported
/// by the other watcher.
pub fn is_worktree_path(path: &Path, workdir: &Path, git_dir: &Path) -> bool {
    if let Ok(relative) = path.strip_prefix(git_dir) {
        return relative == Path::new("index");
    }
    // The `.git` of the main working copy, or of another worktree nested in this one.
    path.strip_prefix(workdir)
        .is_ok_and(|relative| !relative.components().any(|c| c.as_os_str() == ".git"))
}

/// Whether a changed path can change what the graph shows: `HEAD`, `packed-refs`, or any ref
/// (branches, remotes, tags, the stash), `config` (remotes and upstreams), `shallow` (where the
/// history of a shallow clone ends), or what the sidebar lists of the other worktrees: the
/// `HEAD` of each, under `worktrees/<id>/`, which appears and goes with the worktree. Everything
/// else in the git directory, such as objects, the index, logs and lock files, is noise.
pub fn is_ref_path(path: &Path, roots: &[PathBuf]) -> bool {
    let Some(relative) = roots.iter().find_map(|root| path.strip_prefix(root).ok()) else {
        return false;
    };
    if relative.extension().is_some_and(|ext| ext == "lock") {
        return false;
    }
    let mut parts = relative.components();
    match parts.next().and_then(|c| c.as_os_str().to_str()) {
        Some("HEAD" | "packed-refs" | "config" | "shallow") => parts.next().is_none(),
        Some("refs") => true,
        Some("worktrees") => {
            parts.next().is_some()
                && parts.next().is_some_and(|c| c.as_os_str() == "HEAD")
                && parts.next().is_none()
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roots() -> Vec<PathBuf> {
        vec![PathBuf::from("/repo/.git")]
    }

    #[test]
    fn opening_or_reading_a_file_is_not_a_change() {
        use notify::event::{AccessKind, AccessMode, CreateKind, ModifyKind};
        assert!(!is_change(&EventKind::Access(AccessKind::Open(
            AccessMode::Any
        ))));
        assert!(!is_change(&EventKind::Access(AccessKind::Close(
            AccessMode::Read
        ))));
        assert!(!is_change(&EventKind::Access(AccessKind::Close(
            AccessMode::Write
        ))));
        assert!(is_change(&EventKind::Create(CreateKind::File)));
        assert!(is_change(&EventKind::Modify(ModifyKind::Any)));
    }

    #[test]
    fn refs_head_and_packed_refs_count() {
        for path in [
            "/repo/.git/HEAD",
            "/repo/.git/packed-refs",
            "/repo/.git/config",
            "/repo/.git/shallow",
            "/repo/.git/refs/heads/main",
            "/repo/.git/refs/remotes/origin/feature/x",
            "/repo/.git/refs/tags/v1",
            "/repo/.git/refs/stash",
            "/repo/.git/worktrees/wt/HEAD",
            "/repo/.git/refs",
        ] {
            assert!(is_ref_path(Path::new(path), &roots()), "{path}");
        }
    }

    #[test]
    fn everything_else_in_the_git_directory_is_noise() {
        for path in [
            "/repo/.git/index",
            "/repo/.git/objects/ab/cdef",
            "/repo/.git/logs/HEAD",
            "/repo/.git/FETCH_HEAD",
            "/repo/.git/refs/heads/main.lock",
            "/repo/.git/HEAD.lock",
            "/repo/.git/packed-refs.lock",
            "/repo/.git/config.lock",
            "/repo/.git/HEAD/nested",
            "/repo/.git/worktrees/wt/index",
            "/repo/.git/worktrees/wt/HEAD.lock",
            "/repo/.git/worktrees/wt/HEAD/nested",
            "/elsewhere/refs/heads/main",
        ] {
            assert!(!is_ref_path(Path::new(path), &roots()), "{path}");
        }
    }

    #[test]
    fn working_copy_files_and_the_index_count_for_local_changes() {
        let (workdir, git_dir) = (Path::new("/repo"), Path::new("/repo/.git"));
        for path in ["/repo/src/main.rs", "/repo/README.md", "/repo/.git/index"] {
            assert!(
                is_worktree_path(Path::new(path), workdir, git_dir),
                "{path}"
            );
        }
        for path in [
            "/repo/.git/index.lock",
            "/repo/.git/objects/ab/cdef",
            "/repo/.git/refs/heads/main",
            "/repo/sub/.git/index",
            "/elsewhere/file",
        ] {
            assert!(
                !is_worktree_path(Path::new(path), workdir, git_dir),
                "{path}"
            );
        }
    }

    #[test]
    fn a_linked_worktree_watches_both_its_own_and_the_common_directory() {
        let roots = vec![
            PathBuf::from("/repo/.git/worktrees/wt"),
            PathBuf::from("/repo/.git"),
        ];
        assert!(is_ref_path(
            Path::new("/repo/.git/worktrees/wt/HEAD"),
            &roots
        ));
        assert!(is_ref_path(Path::new("/repo/.git/refs/heads/main"), &roots));
    }
}
