use std::collections::HashSet;

use gix::revision::walk::Sorting;
use gix::traverse::commit::simple::CommitTimeOrder;
use serde::Serialize;
use specta::Type;

use crate::error::AppError;
use crate::git::commits::{CommitSummary, collect_refs};
use crate::git::mailmap::{self, Mailmap};

/// How many entries of the HEAD reflog are read, newest first. Git keeps 90 days by default,
/// which on a busy repository can be thousands of lines.
pub const MAX_ENTRIES: usize = 500;

/// How far before the oldest commit of the reflog the reachability walk goes on, so that a
/// commit dated a little earlier than its parent (clock skew) is still found.
const CLOCK_SKEW_SECONDS: i64 = 24 * 60 * 60;

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReflogEntry {
    /// `n` in `HEAD@{n}`; 0 is the newest.
    pub index: u32,
    /// What git did, the part of the message before the first colon: "commit", "checkout",
    /// "rebase (finish)", "reset", "pull", …
    pub action: String,
    /// The rest of the message, e.g. "moving from main to feature" or "moving to HEAD~2".
    pub message: String,
    /// When HEAD moved, seconds since the Unix epoch.
    #[specta(type = f64)]
    pub time: i64,
    /// Where HEAD was before this move; `None` for the first entry of the log.
    pub previous: Option<String>,
    /// The commit HEAD moved to; `None` when it is no longer in the object database (pruned by
    /// `git gc`), and then `id` still names it.
    pub commit: Option<CommitSummary>,
    /// Full hex id of the commit HEAD moved to.
    pub id: String,
    /// True when no branch, remote branch, tag or HEAD reaches the commit any more: it is not
    /// in the graph, and `git gc` will delete it once the reflog entry expires.
    pub ghost: bool,
}

fn git<E: std::fmt::Display>(e: E) -> AppError {
    AppError::Git(e.to_string())
}

/// The HEAD reflog, newest first and at most `MAX_ENTRIES` lines, with each commit marked as a
/// ghost when no ref reaches it.
pub fn head_reflog(repo: &gix::Repository) -> Result<Vec<ReflogEntry>, AppError> {
    let head = repo.head().map_err(git)?;
    let mut log = head.log_iter();
    let Some(lines) = log.rev().map_err(git)? else {
        return Ok(Vec::new());
    };

    let mailmap = mailmap::open(repo);
    let mut entries = Vec::new();
    for (n, line) in lines.take(MAX_ENTRIES).enumerate() {
        let line = line.map_err(git)?;
        // A null id means the ref was deleted; there is no commit to show.
        if line.new_oid.is_null() {
            continue;
        }
        let (action, message) = split_message(&line.message.to_string());
        let commit = summarize(repo, &mailmap, line.new_oid).ok();
        entries.push(ReflogEntry {
            index: u32::try_from(n).unwrap_or(u32::MAX),
            action,
            message,
            time: line.signature.time.seconds,
            previous: (!line.previous_oid.is_null()).then(|| line.previous_oid.to_string()),
            commit,
            id: line.new_oid.to_string(),
            ghost: false,
        });
    }

    let ghosts = unreachable(repo, &entries)?;
    for entry in &mut entries {
        entry.ghost = ghosts.contains(&entry.id);
    }
    Ok(entries)
}

/// "rebase (finish): returning to refs/heads/main" → ("rebase (finish)", "returning to …").
pub fn split_message(message: &str) -> (String, String) {
    match message.split_once(": ") {
        Some((action, rest)) => (action.trim().to_owned(), rest.trim().to_owned()),
        None => (message.trim().to_owned(), String::new()),
    }
}

/// The ids of the entries' commits that no ref reaches. Walks from every tip of the graph,
/// newest first, and stops once the walk is older than the oldest entry's commit.
fn unreachable(
    repo: &gix::Repository,
    entries: &[ReflogEntry],
) -> Result<HashSet<String>, AppError> {
    let mut pending: HashSet<gix::ObjectId> = entries
        .iter()
        .filter(|e| e.commit.is_some())
        .filter_map(|e| gix::ObjectId::from_hex(e.id.as_bytes()).ok())
        .collect();
    // A pruned commit is gone from the repository, so certainly from the graph.
    let mut ghosts: HashSet<String> = entries
        .iter()
        .filter(|e| e.commit.is_none())
        .map(|e| e.id.clone())
        .collect();
    let Some(oldest) = entries
        .iter()
        .filter_map(|e| e.commit.as_ref().map(|c| c.time))
        .min()
    else {
        return Ok(ghosts);
    };

    let tips = collect_refs(repo)?.tips;
    let walk = repo
        .rev_walk(tips)
        .sorting(Sorting::ByCommitTimeCutoff {
            order: CommitTimeOrder::NewestFirst,
            seconds: oldest - CLOCK_SKEW_SECONDS,
        })
        .all()
        .map_err(git)?;
    for info in walk {
        if pending.is_empty() {
            break;
        }
        let info = info.map_err(git)?;
        pending.remove(&info.id);
    }
    ghosts.extend(pending.iter().map(ToString::to_string));
    Ok(ghosts)
}

fn summarize(
    repo: &gix::Repository,
    mailmap: &Mailmap,
    id: gix::ObjectId,
) -> Result<CommitSummary, AppError> {
    let commit = repo.find_commit(id).map_err(git)?;
    let message = commit.message().map_err(git)?;
    let author = commit.author().map_err(git)?;
    let (name, _) = mailmap::resolve(mailmap, author);
    let co_authors: Vec<String> = mailmap::co_authors(mailmap, &message)
        .into_iter()
        .map(|(name, _)| name)
        .collect();
    Ok(CommitSummary {
        id: id.to_string(),
        summary: message.summary().to_string(),
        author: name.to_string(),
        time: author.seconds(),
        parents: commit.parent_ids().map(|p| p.to_string()).collect(),
        co_authors: (!co_authors.is_empty()).then_some(co_authors),
    })
}

#[cfg(test)]
mod tests {
    use super::split_message;

    #[test]
    fn splits_the_action_from_the_message() {
        assert_eq!(
            split_message("rebase (finish): returning to refs/heads/main"),
            (
                "rebase (finish)".to_owned(),
                "returning to refs/heads/main".to_owned()
            )
        );
        assert_eq!(
            split_message("commit (amend): fix typo"),
            ("commit (amend)".to_owned(), "fix typo".to_owned())
        );
        assert_eq!(split_message("clone"), ("clone".to_owned(), String::new()));
    }
}
