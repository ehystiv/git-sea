//! The other worktrees of a repository, like `git worktree list`: the main working copy and every
//! linked worktree, each with the branch or commit it has checked out.

use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeEntry {
    /// Where the worktree's files are; for a bare main repository, its git directory.
    pub path: String,
    /// Short name of the branch checked out (`main`, `feature/x`); `None` when HEAD is detached.
    pub branch: Option<String>,
    /// Full hex id of the commit checked out; `None` on a branch with no commit yet.
    pub head: Option<String>,
    /// The main working copy (or the bare repository) the linked worktrees belong to.
    pub main: bool,
    /// The main repository is bare: it has no files of its own.
    pub bare: bool,
    /// `git worktree lock` protects it from pruning (usually on a removable drive).
    pub locked: bool,
    /// Its folder is gone: `git worktree prune` would forget it, and it cannot be opened.
    pub missing: bool,
}

fn git<E: std::fmt::Display>(e: E) -> AppError {
    AppError::Git(e.to_string())
}

/// The same directory, however it was spelled (relative, through a symlink, with `..`).
fn same_dir(a: &Path, b: &Path) -> bool {
    let real = |p: &Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    real(a) == real(b)
}

/// The branch and the commit `repo` has checked out.
fn checked_out(repo: &gix::Repository) -> (Option<String>, Option<String>) {
    let Ok(head) = repo.head() else {
        return (None, None);
    };
    let branch = head.referent_name().map(|name| name.shorten().to_string());
    let id = head.id().map(|id| id.to_string());
    (branch, id)
}

/// Every worktree of the repository but `repo`'s own: the main one first, then the linked ones by
/// path. Empty for a repository without linked worktrees.
pub fn list_worktrees(repo: &gix::Repository) -> Result<Vec<WorktreeEntry>, AppError> {
    let mut entries = Vec::new();

    let main = repo.main_repo().map_err(git)?;
    if !same_dir(main.git_dir(), repo.git_dir()) {
        let (branch, head) = checked_out(&main);
        let bare = main.workdir().is_none();
        let path = main.workdir().unwrap_or_else(|| main.git_dir());
        entries.push(WorktreeEntry {
            path: path.to_string_lossy().into_owned(),
            branch,
            head,
            main: true,
            bare,
            locked: false,
            missing: !path.is_dir(),
        });
    }

    let mut linked = Vec::new();
    for proxy in repo.worktrees().map_err(git)? {
        if same_dir(proxy.git_dir(), repo.git_dir()) {
            continue;
        }
        let Ok(path) = proxy.base() else {
            continue;
        };
        let locked = proxy.is_locked();
        let missing = !path.is_dir();
        let (branch, head) = proxy
            .into_repo_with_possibly_inaccessible_worktree()
            .map(|wt| checked_out(&wt))
            .unwrap_or((None, None));
        linked.push(WorktreeEntry {
            path: path.to_string_lossy().into_owned(),
            branch,
            head,
            main: false,
            bare: false,
            locked,
            missing,
        });
    }
    linked.sort_by(|a, b| a.path.cmp(&b.path));
    entries.extend(linked);
    Ok(entries)
}
