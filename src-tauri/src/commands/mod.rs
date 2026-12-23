use std::path::PathBuf;

use tauri::ipc::Channel;
use tauri::{Emitter, State};

use crate::cache::{self, CacheUsage, CachedGraph, Fingerprint, MIN_CACHED_COMMITS};
use crate::ci::pulls::PullRequestsReport;
use crate::ci::remote::RepoWeb;
use crate::ci::runs::CiRunsReport;
use crate::ci::{self, CiOverview, CiProvider};
use crate::editor::{EditorChoice, EditorsStatus};
use crate::error::AppError;
use crate::git::activity::{self, ActivityEvent};
use crate::git::blame::{self, FileBlame};
use crate::git::cleanup::{self, CleanupReport};
use crate::git::commits::{self, LoadEvent, RefFilter};
use crate::git::diff::{self, CommitDetails, FileDiff};
use crate::git::fetch::{FetchState, Fetcher};
use crate::git::line_history::{self, LineHistory};
use crate::git::mailmap;
use crate::git::moved::{self, FileMoves};
use crate::git::reflog::{self, ReflogEntry};
use crate::git::repo::{self, RepoInfo};
use crate::git::search::{self, SearchField, SearchResult};
use crate::git::shallow;
use crate::git::signature::{self, CommitSignature};
use crate::git::stash::{self, StashEntry};
use crate::git::submodule::{self, SubmoduleChange};
use crate::git::tree::{self, FileContent, TreeFile};
use crate::git::upstream::{self, Upstream};
use crate::git::worktree::{self, WorktreeStatus};
use crate::git::worktrees::{self, WorktreeEntry};
use crate::launch::LaunchPaths;
use crate::session::AppState;
use crate::shell_command::{self, ShellCommandStatus};
use crate::watcher::RepoWatcher;

/// Event sent to the frontend, with the session id as payload, when a repository's refs change.
pub const REPO_CHANGED_EVENT: &str = "repo-changed";
/// Event sent to the frontend, with the session id as payload, when the working copy or the index
/// changes (files edited, staged or unstaged).
pub const WORKTREE_CHANGED_EVENT: &str = "worktree-changed";
/// Event sent to the frontend, with the session id as payload, when a background fetch starts or
/// ends; `fetch_status` tells how it went.
pub const FETCH_CHANGED_EVENT: &str = "fetch-changed";

/// Opens a repository read-only, registers a session for it and returns a summary.
#[tauri::command]
#[specta::specta]
pub async fn open_repo(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
    auto_fetch: bool,
) -> Result<RepoInfo, AppError> {
    // Passed with every open, so a repository opened at launch already follows the setting.
    crate::git::fetch::set_automatic(auto_fetch);
    let session_id = state.next_session_id();
    let id = session_id.clone();
    let (info, handle) =
        tauri::async_runtime::spawn_blocking(move || repo::open(&PathBuf::from(path), id))
            .await
            .map_err(|err| AppError::Internal(err.to_string()))??;
    let watchers = [
        start_watcher(&app, &session_id, &handle),
        start_worktree_watcher(&app, &session_id, &handle),
    ];
    let fetcher = {
        let app = app.clone();
        let id = session_id.clone();
        Fetcher::start(&handle.to_thread_local(), move || {
            let _ = app.emit(FETCH_CHANGED_EVENT, id.as_str());
        })
    };
    state.insert(
        session_id,
        handle,
        watchers.into_iter().flatten().collect(),
        fetcher,
    );
    Ok(info)
}

/// Watching is a convenience: if it cannot start (no file system events, too many watches), the
/// repository still opens, it just does not refresh by itself.
fn start_watcher(
    app: &tauri::AppHandle,
    session_id: &str,
    handle: &gix::ThreadSafeRepository,
) -> Option<RepoWatcher> {
    let repo = handle.to_thread_local();
    let app = app.clone();
    let id = session_id.to_owned();
    let started = RepoWatcher::start(repo.git_dir(), repo.common_dir(), move || {
        let _ = app.emit(REPO_CHANGED_EVENT, id.as_str());
    });
    match started {
        Ok(watcher) => Some(watcher),
        Err(err) => {
            tracing::warn!(%err, "not watching the repository for changes");
            None
        }
    }
}

/// Like `start_watcher`, for the working copy. A bare repository has none.
fn start_worktree_watcher(
    app: &tauri::AppHandle,
    session_id: &str,
    handle: &gix::ThreadSafeRepository,
) -> Option<RepoWatcher> {
    let repo = handle.to_thread_local();
    let workdir = repo.workdir()?;
    let app = app.clone();
    let id = session_id.to_owned();
    let (mailmap_app, mailmap_id) = (app.clone(), id.clone());
    let started = RepoWatcher::start_worktree(
        workdir,
        repo.git_dir(),
        move || {
            let _ = app.emit(WORKTREE_CHANGED_EVENT, id.as_str());
        },
        // Authors are named by `.mailmap`: the graph is loaded again, as after a new ref.
        move || {
            let _ = mailmap_app.emit(REPO_CHANGED_EVENT, mailmap_id.as_str());
        },
    );
    match started {
        Ok(watcher) => Some(watcher),
        Err(err) => {
            tracing::warn!(%err, "not watching the working copy for changes");
            None
        }
    }
}

/// Drops the session of a repository and stops any load still running on it.
#[tauri::command]
#[specta::specta]
pub fn close_repo(state: State<'_, AppState>, session_id: String) {
    state.remove(&session_id);
}

/// Streams every commit of the repository, in topological order, through `on_event`.
/// With `only`, just the commits reachable from those refs (the branch filter); every ref is still
/// sent. The full graph comes from the on-disk cache when the repository's refs are unchanged
/// since it was written. Starting a new load on the same session cancels the previous one.
#[tauri::command]
#[specta::specta]
pub async fn load_commits(
    state: State<'_, AppState>,
    session_id: String,
    only: Option<Vec<RefFilter>>,
    on_event: Channel<LoadEvent>,
) -> Result<(), AppError> {
    let session = state.get(&session_id)?;
    let generation = session.begin_load();
    let cache_dir = state.cache_dir().to_path_buf();

    tauri::async_runtime::spawn_blocking(move || {
        let repo = commits::repo_for_walk(&session.handle());
        let snapshot = commits::collect_refs(&repo)?;
        let fingerprint = Fingerprint::of(&snapshot.labels)
            .with_mailmap(&mailmap::open(&repo))
            .with_shallow(&shallow::boundary(&repo));
        let tips = snapshot.tips_for(only.as_deref());
        if on_event
            .send(LoadEvent::Refs {
                refs: snapshot.labels,
            })
            .is_err()
        {
            return Ok(());
        }

        let cache_file = cache::path_for(&cache_dir, repo.git_dir());
        let cancelled = || !session.is_current_load(generation);
        let mut send = |commits: Vec<_>, rows: Vec<_>| {
            on_event.send(LoadEvent::Chunk { commits, rows }).is_ok()
        };

        // A filtered graph is quick to rebuild and would only push the full one out of the cache.
        let cached = if only.is_none() {
            cache::load(&cache_file, repo.git_dir(), &fingerprint)
        } else {
            None
        };
        let (stats, to_cache) = match cached {
            Some(graph) => (commits::stream_cached(&graph, &cancelled, &mut send), None),
            None => {
                let mut collected = CachedGraph {
                    commits: Vec::new(),
                    rows: Vec::new(),
                    max_lanes: 0,
                };
                let stats =
                    commits::stream_commits(&repo, tips, &cancelled, &mut |commits, rows| {
                        collected.commits.extend(commits.iter().cloned());
                        collected.rows.extend(rows.iter().cloned());
                        send(commits, rows)
                    })?;
                collected.max_lanes = stats.max_lanes;
                (stats, only.is_none().then_some(collected))
            }
        };

        if !session.is_current_load(generation) {
            return Ok(());
        }
        let _ = on_event.send(LoadEvent::Done {
            total: stats.total,
            setup_ms: stats.setup_ms,
            first_chunk_ms: stats.first_chunk_ms,
            total_ms: stats.total_ms,
            max_lanes: stats.max_lanes,
            from_cache: stats.from_cache,
        });

        // Written after `Done`, so saving never delays what the user sees.
        if let Some(graph) = to_cache
            && graph.commits.len() >= MIN_CACHED_COMMITS
            && graph.commits.len() == stats.total as usize
            && let Err(err) = cache::store(&cache_file, repo.git_dir(), &fingerprint, &graph)
        {
            tracing::warn!(%err, "could not write the graph cache");
        }
        Ok(())
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Streams the history of one commit (it and its ancestors), laid out as a graph of its own, for
/// a replay that ends there. Leaves the session's load and the cache alone.
#[tauri::command]
#[specta::specta]
pub async fn replay_commits(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    on_event: Channel<LoadEvent>,
) -> Result<(), AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = commits::repo_for_walk(&session.handle());
        let tip = gix::ObjectId::from_hex(commit_id.as_bytes())
            .map_err(|_| AppError::Git(format!("not an object id: {commit_id}")))?;
        let refs = commits::collect_refs(&repo)?.labels;
        if on_event.send(LoadEvent::Refs { refs }).is_err() {
            return Ok(());
        }
        let stats = commits::stream_commits(&repo, vec![tip], &|| false, &mut |commits, rows| {
            on_event.send(LoadEvent::Chunk { commits, rows }).is_ok()
        })?;
        let _ = on_event.send(LoadEvent::Done {
            total: stats.total,
            setup_ms: stats.setup_ms,
            first_chunk_ms: stats.first_chunk_ms,
            total_ms: stats.total_ms,
            max_lanes: stats.max_lanes,
            from_cache: false,
        });
        Ok(())
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Metadata and changed files of one commit, compared with its first parent, or with `base`
/// (another parent of a merge, or any commit) when given.
#[tauri::command]
#[specta::specta]
pub async fn commit_details(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    base: Option<String>,
) -> Result<CommitDetails, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        diff::commit_details(&repo, &commit_id, base.as_deref())
            .map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Whether a commit is signed (GPG, SSH or X.509) and whether the signature checks out against
/// the user's keys. Kept apart from `commit_details` because the check runs git and gpg.
#[tauri::command]
#[specta::specta]
pub async fn commit_signature(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
) -> Result<CommitSignature, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        signature::commit_signature(&repo, &commit_id)
            .map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// The best common ancestor of two commits (`git merge-base`), or `None` when there is none.
#[tauri::command]
#[specta::specta]
pub async fn merge_base(
    state: State<'_, AppState>,
    session_id: String,
    a: String,
    b: String,
) -> Result<Option<String>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = commits::repo_for_walk(&session.handle());
        diff::merge_base(&repo, &a, &b).map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Line diff of one file of a commit, against its first parent or `base`. `old_path` is the
/// previous path of a renamed file.
#[tauri::command]
#[specta::specta]
pub async fn file_diff(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    path: String,
    old_path: Option<String>,
    base: Option<String>,
) -> Result<FileDiff, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        diff::file_diff(
            &repo,
            &commit_id,
            &path,
            old_path.as_deref(),
            base.as_deref(),
        )
        .map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// The lines that a commit moved instead of removing and adding them, in all its files, compared
/// with its first parent or with `base` when given.
#[tauri::command]
#[specta::specta]
pub async fn moved_lines(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    base: Option<String>,
) -> Result<Vec<FileMoves>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        moved::commit_moves(&repo, &commit_id, base.as_deref())
            .map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// For every line of a file as it is in a commit, the commit that last changed it.
#[tauri::command]
#[specta::specta]
pub async fn blame_file(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    path: String,
) -> Result<FileBlame, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = commits::repo_for_walk(&session.handle());
        blame::blame_file(&repo, &commit_id, &path)
            .map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// The history of lines `start..=end` (1-based) of a file as it is in a commit (`git log -L`).
#[tauri::command]
#[specta::specta]
pub async fn line_history(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    path: String,
    start: u32,
    end: u32,
) -> Result<LineHistory, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        line_history::line_history(&repo, &commit_id, &path, start, end)
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// How a commit moved the submodule at `path`: the submodule's commits between the old and the
/// new pointer, read from its local repository.
#[tauri::command]
#[specta::specta]
pub async fn submodule_change(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    path: String,
    old_path: Option<String>,
    base: Option<String>,
) -> Result<SubmoduleChange, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        submodule::submodule_change(
            &repo,
            &commit_id,
            &path,
            old_path.as_deref(),
            base.as_deref(),
        )
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Where the repository of the submodule at `path` is on disk, to open it in a tab; `None` when it
/// was never cloned.
#[tauri::command]
#[specta::specta]
pub async fn submodule_repo(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
) -> Result<Option<String>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        submodule::submodule_repo(&repo, &path).map(|p| p.display().to_string())
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))
}

/// Every file of the tree of a commit, sorted by path, to browse the repository as it was then.
#[tauri::command]
#[specta::specta]
pub async fn list_files(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
) -> Result<Vec<TreeFile>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        tree::list_files(&repo, &commit_id).map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// The content of one file as it is in a commit.
#[tauri::command]
#[specta::specta]
pub async fn file_content(
    state: State<'_, AppState>,
    session_id: String,
    commit_id: String,
    path: String,
) -> Result<FileContent, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        tree::file_content(&repo, &commit_id, &path)
            .map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Which files every commit changed (merges left out), for the hotspots of the statistics, with
/// progress on the way; with `lines`, also the lines added and removed in each (much slower). Every ref is read, as in a search; the frontend keeps the commits it has.
/// Commits read before on this session are not read again. A new request stops the previous one.
#[tauri::command]
#[specta::specta]
pub async fn file_activity(
    state: State<'_, AppState>,
    session_id: String,
    lines: bool,
    on_event: Channel<ActivityEvent>,
) -> Result<(), AppError> {
    let session = state.get(&session_id)?;
    let generation = session.begin_activity();
    tauri::async_runtime::spawn_blocking(move || {
        let tips = commits::collect_refs(&session.repo())?.tips;
        let cancelled = || !session.is_current_activity(generation);
        let progress = |done, total| {
            let _ = on_event.send(ActivityEvent::Progress { done, total });
        };
        let result = activity::file_activity(
            &session.handle(),
            tips,
            &session.activity,
            lines,
            &cancelled,
            &progress,
        )
        .map_err(|err| repo::in_partial_clone(&session.repo(), err))?;
        if let Some(result) = result {
            let _ = on_event.send(ActivityEvent::Done(result));
        }
        Ok(())
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Stashes of the repository, newest first.
#[tauri::command]
#[specta::specta]
pub async fn list_stashes(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<Vec<StashEntry>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || stash::list_stashes(&session.repo()))
        .await
        .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Where HEAD has been, newest first, with the commits no ref reaches any more marked as ghosts.
#[tauri::command]
#[specta::specta]
pub async fn head_reflog(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<Vec<ReflogEntry>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || reflog::head_reflog(&session.repo()))
        .await
        .map_err(|err| AppError::Internal(err.to_string()))?
}

/// The other worktrees of the repository (`git worktree list` without this one), main first.
#[tauri::command]
#[specta::specta]
pub async fn list_worktrees(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<Vec<WorktreeEntry>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || worktrees::list_worktrees(&session.repo()))
        .await
        .map_err(|err| AppError::Internal(err.to_string()))?
}

/// How many graph files the cache holds and their size.
#[tauri::command]
#[specta::specta]
pub fn cache_usage(state: State<'_, AppState>) -> CacheUsage {
    cache::usage(state.cache_dir())
}

/// Deletes every graph file of the cache; graphs are built again on the next load.
#[tauri::command]
#[specta::specta]
pub fn clear_cache(state: State<'_, AppState>) -> Result<u32, AppError> {
    cache::clear(state.cache_dir()).map_err(|err| AppError::Internal(err.to_string()))
}

/// The upstream of every local branch that has one.
#[tauri::command]
#[specta::specta]
pub async fn list_upstreams(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<Vec<Upstream>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || upstream::list_upstreams(&session.repo()))
        .await
        .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Refs worth cleaning up: remote branches gone from their remote, local branches whose upstream
/// is gone or that have none, and local branches HEAD already holds. Asks each remote for its
/// branches (`git ls-remote`); a remote that cannot be reached is listed in `errors`.
#[tauri::command]
#[specta::specta]
pub async fn cleanup_report(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<CleanupReport, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = commits::repo_for_walk(&session.handle());
        let dir = repo
            .workdir()
            .unwrap_or_else(|| repo.git_dir())
            .to_path_buf();
        cleanup::cleanup_report(&repo, &|remote| cleanup::ls_remote_heads(&dir, remote))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Commits whose whole message contains `text`, or that changed the path `text`. Searches every
/// ref (the frontend drops what the branch filter hides). A new search on the same session stops
/// the previous one, which then returns early with `cancelled` set.
#[tauri::command]
#[specta::specta]
pub async fn search_commits(
    state: State<'_, AppState>,
    session_id: String,
    field: SearchField,
    text: String,
) -> Result<SearchResult, AppError> {
    let session = state.get(&session_id)?;
    let generation = session.begin_search();
    tauri::async_runtime::spawn_blocking(move || {
        let repo = commits::repo_for_walk(&session.handle());
        let tips = commits::collect_refs(&repo)?.tips;
        let cancelled = || !session.is_current_search(generation);
        search::search_commits(&repo, tips, field, &text, &cancelled)
            .map_err(|err| repo::in_partial_clone(&repo, err))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Local changes of the working copy: staged and not, like `git status`.
#[tauri::command]
#[specta::specta]
pub async fn worktree_status(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<WorktreeStatus, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || worktree::worktree_status(&session.repo()))
        .await
        .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Line diff of one locally changed file: HEAD → index when `staged`, else index → disk.
#[tauri::command]
#[specta::specta]
pub async fn worktree_diff(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
    old_path: Option<String>,
    staged: bool,
) -> Result<FileDiff, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        worktree::worktree_diff(&session.repo(), &path, old_path.as_deref(), staged)
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// How the background fetch of the remote branches is going.
#[tauri::command]
#[specta::specta]
pub fn fetch_status(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<FetchState, AppError> {
    Ok(state.get(&session_id)?.fetcher.state())
}

/// Fetches the remote branches now instead of waiting for the next round.
#[tauri::command]
#[specta::specta]
pub fn fetch_now(state: State<'_, AppState>, session_id: String) -> Result<(), AppError> {
    state.get(&session_id)?.fetcher.fetch_now();
    Ok(())
}

/// The workflows defined in HEAD and the refs a push or a pull request would start them on.
#[tauri::command]
#[specta::specta]
pub async fn ci_overview(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<CiOverview, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        let refs = commits::collect_refs(&repo)?;
        ci::overview(&repo, &refs.labels)
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Recent runs of the CI services the repository's workflows belong to. Calls their APIs.
#[tauri::command]
#[specta::specta]
pub async fn ci_runs(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<CiRunsReport, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        let (definitions, _) = ci::read_definitions(&repo)?;
        let providers: Vec<CiProvider> = definitions.iter().map(|d| d.provider).collect();
        let remote = ci::remote::main_remote(&repo);
        Ok(ci::runs::fetch_runs(&providers, remote.as_ref()))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// The recently updated pull requests (GitHub) or merge requests (GitLab) of the main remote's
/// project. Calls the service's API.
#[tauri::command]
#[specta::specta]
pub async fn pull_requests(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<PullRequestsReport, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let remote = ci::remote::main_remote(&session.repo());
        ci::pulls::fetch_pulls(remote.as_ref())
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))
}

/// Saves the token for a CI service in the Keychain; None removes it. A GitHub or GitLab token is
/// saved for the server of the repository's main remote, and only ever sent there.
#[tauri::command]
#[specta::specta]
pub async fn ci_set_token(
    state: State<'_, AppState>,
    session_id: String,
    provider: CiProvider,
    token: Option<String>,
) -> Result<(), AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let remote = ci::remote::main_remote(&session.repo())
            .ok_or_else(|| AppError::Internal("the repository has no remote".into()))?;
        let result = match token.as_deref().map(str::trim) {
            Some(token) if !token.is_empty() => {
                ci::auth::keychain_set(provider, &remote.host, token)
            }
            _ => ci::auth::keychain_delete(provider, &remote.host),
        };
        result.map_err(AppError::Internal)
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Where the repository's commits can be seen on the web (from `origin`, else the first remote),
/// or `None` for a local repository or an unknown service.
#[tauri::command]
#[specta::specta]
pub async fn repo_web(
    state: State<'_, AppState>,
    session_id: String,
) -> Result<Option<RepoWeb>, AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        crate::ci::remote::main_remote(&session.repo()).and_then(|remote| remote.commit_page())
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))
}

/// Kinds of file the views can be exported as.
#[derive(Debug, Clone, Copy, serde::Deserialize, specta::Type)]
pub enum ExportFormat {
    Png,
    Gif,
    Webm,
    Mp4,
}

impl ExportFormat {
    fn filter(self) -> (&'static str, &'static str) {
        match self {
            ExportFormat::Png => ("PNG", "png"),
            ExportFormat::Gif => ("GIF", "gif"),
            ExportFormat::Webm => ("WebM", "webm"),
            ExportFormat::Mp4 => ("MP4", "mp4"),
        }
    }
}

/// Asks where to save an export (an image or a video, sent as base64) and writes it there.
/// Returns the path, or `None` when the user cancelled. The dialog is opened here, so the
/// frontend has no way to write anywhere it was not told to.
#[tauri::command]
#[specta::specta]
pub async fn save_export(
    app: tauri::AppHandle,
    file_name: String,
    base64: String,
    format: ExportFormat,
) -> Result<Option<String>, AppError> {
    use base64::Engine;
    use tauri_plugin_dialog::DialogExt;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64.as_bytes())
        .map_err(|err| AppError::Internal(format!("not a base64 file: {err}")))?;
    let (name, extension) = format.filter();
    tauri::async_runtime::spawn_blocking(move || {
        let Some(chosen) = app
            .dialog()
            .file()
            .add_filter(name, &[extension])
            .set_file_name(&file_name)
            .blocking_save_file()
        else {
            return Ok(None);
        };
        let path = chosen
            .into_path()
            .map_err(|err| AppError::Internal(err.to_string()))?;
        std::fs::write(&path, bytes).map_err(|err| AppError::Internal(err.to_string()))?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Opens a web page (a CI run) in the default browser. Only `https` links are opened.
#[tauri::command]
#[specta::specta]
pub fn open_url(url: String) -> Result<(), AppError> {
    if !url.starts_with("https://") || url.contains(char::is_whitespace) {
        return Err(AppError::Internal(format!("not an https link: {url}")));
    }
    crate::process::open_url(&url).map_err(|err| AppError::Internal(err.to_string()))
}

/// Opens a file of the working copy (`path` as the other commands give it), at `line` when
/// given, in the editor chosen in the settings. A bare repository has no files to open.
#[tauri::command]
#[specta::specta]
pub async fn open_in_editor(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
    line: Option<u32>,
    editor: EditorChoice,
) -> Result<(), AppError> {
    let session = state.get(&session_id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = session.repo();
        let workdir = repo
            .workdir()
            .ok_or_else(|| AppError::Internal("a bare repository has no working copy".into()))?;
        let file = crate::editor::file_in_workdir(workdir, &path)?;
        crate::editor::open(&editor, &file, line)
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))?
}

/// Which known editors are installed, and the one "Automatic" opens.
#[tauri::command]
#[specta::specta]
pub async fn editors_status() -> Result<EditorsStatus, AppError> {
    tauri::async_runtime::spawn_blocking(crate::editor::editors_status)
        .await
        .map_err(|err| AppError::Internal(err.to_string()))
}

/// The user's system language (a BCP 47 tag such as "it-IT"), for the default UI language.
#[tauri::command]
#[specta::specta]
pub fn system_locale() -> Option<String> {
    crate::i18n::system_locale()
}

/// What a bug report needs to know about the system git-sea runs on.
#[derive(Debug, Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub app_version: String,
    /// `macos`, `linux` or `windows`.
    pub os: String,
    pub arch: String,
    /// What `git --version` says, or None when git is missing.
    pub git: Option<String>,
}

#[tauri::command]
#[specta::specta]
pub async fn diagnostics(app: tauri::AppHandle) -> Result<Diagnostics, AppError> {
    let app_version = app.package_info().version.to_string();
    tauri::async_runtime::spawn_blocking(move || Diagnostics {
        app_version,
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        git: crate::git::fetch::git_version(),
    })
    .await
    .map_err(|err| AppError::Internal(err.to_string()))
}

/// Turns the automatic background fetches on or off. A fetch asked for with `fetch_now` still runs.
#[tauri::command]
#[specta::specta]
pub fn set_auto_fetch(enabled: bool) {
    crate::git::fetch::set_automatic(enabled);
}

/// Sets the language of the native menu and of the messages the backend sends.
#[tauri::command]
#[specta::specta]
pub fn set_language(
    app: tauri::AppHandle,
    language: crate::i18n::Language,
) -> Result<(), AppError> {
    crate::i18n::set(language);
    let menu = crate::build_menu(&app).map_err(|err| AppError::Internal(err.to_string()))?;
    app.set_menu(menu)
        .map(|_| ())
        .map_err(|err| AppError::Internal(err.to_string()))
}

/// Repositories asked for from a terminal or the system, waiting to be opened; each is returned
/// once. Called at start and on every `open-paths` event.
#[tauri::command]
#[specta::specta]
pub fn take_launch_paths(waiting: State<'_, LaunchPaths>) -> Vec<String> {
    waiting.take()
}

/// Whether the `git-sea` shell command can be installed, and whether it is.
#[tauri::command]
#[specta::specta]
pub fn shell_command_status() -> ShellCommandStatus {
    shell_command::status()
}

/// Installs the `git-sea` shell command (macOS), asking for a password when needed.
#[tauri::command]
#[specta::specta]
pub async fn install_shell_command() -> Result<ShellCommandStatus, AppError> {
    tauri::async_runtime::spawn_blocking(shell_command::install)
        .await
        .map_err(|err| AppError::Internal(err.to_string()))?
}
