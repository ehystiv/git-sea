//! Submodules: what a commit did to a submodule pointer (the submodule's commits between the old
//! and the new one), and where the submodule's own repository is on disk, to open it in a tab.
//! Only the local repository of the submodule is read: commits it doesn't have are not fetched.

use std::path::{Path, PathBuf};

use gix::revision::walk::Sorting;
use gix::traverse::commit::simple::CommitTimeOrder;
use serde::Serialize;
use specta::Type;

use crate::error::AppError;
use crate::git::diff::{base_tree, git, parse_id};
use crate::git::mailmap;

/// Commits listed in each direction before the list is cut.
pub const MAX_SUBMODULE_COMMITS: usize = 200;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SubmoduleCommit {
    pub id: String,
    pub summary: String,
    /// After the submodule's mailmap.
    pub author: String,
    /// Seconds since the Unix epoch.
    #[specta(type = f64)]
    pub time: i64,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SubmoduleChange {
    pub path: String,
    /// The commit the pointer held before; `None` when the submodule was added.
    pub old_id: Option<String>,
    /// The commit the pointer holds after; `None` when the submodule was removed.
    pub new_id: Option<String>,
    /// Where the submodule's repository is (its working copy when checked out); `None` when it
    /// was never cloned here.
    pub repo_path: Option<String>,
    /// One of the two commits is not in the local repository of the submodule (it needs a fetch).
    pub missing: bool,
    /// Commits the new pointer has and the old one hasn't, newest first (`git log old..new`);
    /// empty when the submodule was added or removed.
    pub added: Vec<SubmoduleCommit>,
    /// Commits the old pointer had and the new one hasn't: the pointer went back or sideways.
    pub removed: Vec<SubmoduleCommit>,
    /// True when a list was cut at `MAX_SUBMODULE_COMMITS`.
    pub truncated: bool,
}

/// The commit a submodule pointer at `path` of `tree` holds, if that entry is a submodule.
fn pointer_at(tree: &gix::Tree<'_>, path: &str) -> Result<Option<gix::ObjectId>, AppError> {
    Ok(tree
        .lookup_entry_by_path(path)
        .map_err(git)?
        .filter(|entry| entry.mode().is_commit())
        .map(|entry| entry.object_id()))
}

/// How the submodule at `path` changed in `commit_id`, compared with its first parent or `base`.
/// `old_path` is the submodule's previous path when it was moved.
pub fn submodule_change(
    repo: &gix::Repository,
    commit_id: &str,
    path: &str,
    old_path: Option<&str>,
    base: Option<&str>,
) -> Result<SubmoduleChange, AppError> {
    let commit = repo.find_commit(parse_id(commit_id)?).map_err(git)?;
    let new_id = pointer_at(&commit.tree().map_err(git)?, path)?;
    let old_id = match base_tree(repo, &commit, base)? {
        Some((_, tree)) => pointer_at(&tree, old_path.unwrap_or(path))?,
        None => None,
    };
    let mut change = SubmoduleChange {
        path: path.to_owned(),
        old_id: old_id.map(|id| id.to_string()),
        new_id: new_id.map(|id| id.to_string()),
        repo_path: None,
        missing: false,
        added: Vec::new(),
        removed: Vec::new(),
        truncated: false,
    };
    let Some(location) = submodule_repo(repo, path) else {
        return Ok(change);
    };
    change.repo_path = Some(location.display().to_string());
    let Ok(sub) = gix::open(&location) else {
        return Ok(change);
    };
    let has = |id: Option<gix::ObjectId>| id.is_none_or(|id| sub.find_commit(id).is_ok());
    if !has(old_id) || !has(new_id) {
        change.missing = true;
        return Ok(change);
    }
    // An added or removed submodule brings in or takes out its whole history: nothing to list.
    let (Some(old), Some(new)) = (old_id, new_id) else {
        return Ok(change);
    };
    let mailmap = mailmap::open(&sub);
    let (added, cut_added) = commits_between(&sub, &mailmap, new, old)?;
    let (removed, cut_removed) = commits_between(&sub, &mailmap, old, new)?;
    change.added = added;
    change.removed = removed;
    change.truncated = cut_added || cut_removed;
    Ok(change)
}

/// The commits reachable from `tip` and not from `hidden`, newest first, at most
/// `MAX_SUBMODULE_COMMITS`; and whether there were more.
fn commits_between(
    repo: &gix::Repository,
    mailmap: &mailmap::Mailmap,
    tip: gix::ObjectId,
    hidden: gix::ObjectId,
) -> Result<(Vec<SubmoduleCommit>, bool), AppError> {
    let walk = repo
        .rev_walk([tip])
        .with_hidden([hidden])
        .sorting(Sorting::ByCommitTime(CommitTimeOrder::NewestFirst))
        .all()
        .map_err(git)?;
    let mut commits = Vec::new();
    for info in walk {
        let info = info.map_err(git)?;
        if commits.len() == MAX_SUBMODULE_COMMITS {
            return Ok((commits, true));
        }
        let commit = info.object().map_err(git)?;
        let author = commit.author().map_err(git)?;
        let (name, _) = mailmap::resolve(mailmap, author);
        commits.push(SubmoduleCommit {
            id: info.id.to_string(),
            summary: commit.message().map_err(git)?.summary().to_string(),
            author: name.to_string(),
            time: author.seconds(),
        });
    }
    Ok((commits, false))
}

/// Where the repository of the submodule at `path` is: its working copy when it is checked out
/// (what a tab opens), else its repository under `.git/modules/`. `None` when there is neither.
pub fn submodule_repo(repo: &gix::Repository, path: &str) -> Option<PathBuf> {
    // Tree paths are relative and never climb: anything else must not lead outside the repository.
    let relative = Path::new(path);
    if path.is_empty()
        || relative
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
    {
        return None;
    }
    // `.gitmodules` names the submodule; its repository is stored under that name.
    let configured = repo.submodules().ok().flatten().and_then(|mut modules| {
        modules.find(|module| module.path().is_ok_and(|p| p.as_slice() == path.as_bytes()))
    });
    if let Some(module) = configured {
        if let Ok(work_dir) = module.work_dir()
            && is_checkout(&work_dir)
        {
            return Some(work_dir);
        }
        if let Ok(git_dir) = module.git_dir()
            && git_dir.is_dir()
        {
            return Some(git_dir);
        }
    }
    // Without a `.gitmodules` entry (removed since, or never written), the name is the path.
    if let Some(workdir) = repo.workdir() {
        let work_dir = workdir.join(path);
        if is_checkout(&work_dir) {
            return Some(work_dir);
        }
    }
    let git_dir = repo.common_dir().join("modules").join(path);
    git_dir.is_dir().then_some(git_dir)
}

/// A directory with its own `.git` (a directory, or a file pointing to one): not discovered
/// upwards, so an empty submodule folder does not count as the superproject.
fn is_checkout(dir: &Path) -> bool {
    dir.join(".git").exists()
}
