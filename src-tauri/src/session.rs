use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;

use crate::error::AppError;
use crate::git::activity::ActivityCache;
use crate::git::fetch::Fetcher;
use crate::watcher::RepoWatcher;

struct OpenRepo {
    handle: Arc<gix::ThreadSafeRepository>,
    config: ConfigStamp,
}

/// Size and time of the repository's configuration files, to tell when they change.
#[derive(PartialEq, Eq)]
struct ConfigStamp([Option<(u64, SystemTime)>; 2]);

impl ConfigStamp {
    fn of(repo: &gix::ThreadSafeRepository) -> Self {
        let stamp = |path: PathBuf| {
            let meta = std::fs::metadata(path).ok()?;
            Some((meta.len(), meta.modified().ok()?))
        };
        let git_dir = repo.git_dir();
        let common_dir = repo.to_thread_local().common_dir().to_path_buf();
        Self([
            stamp(common_dir.join("config")),
            stamp(git_dir.join("config.worktree")),
        ])
    }
}

/// Backend state of one open repository (one per tab).
pub struct RepoSession {
    repo: Mutex<OpenRepo>,
    /// Bumped on every commit load (and on close); a running load stops when its
    /// generation is no longer the current one.
    load_generation: AtomicU64,
    /// Same as `load_generation`, for searches: a new search stops the one still running.
    search_generation: AtomicU64,
    /// Same as `load_generation`, for reading which files the commits changed.
    activity_generation: AtomicU64,
    /// The files changed by every commit read so far; commits never change, so it only grows.
    pub activity: Mutex<ActivityCache>,
    /// Keep watching the repository's refs and working copy for as long as the session lives.
    _watchers: Vec<RepoWatcher>,
    /// Keeps the remote branches up to date for as long as the session lives.
    pub fetcher: Fetcher,
}

impl RepoSession {
    fn new(repo: gix::ThreadSafeRepository, watchers: Vec<RepoWatcher>, fetcher: Fetcher) -> Self {
        Self {
            repo: Mutex::new(OpenRepo {
                config: ConfigStamp::of(&repo),
                handle: Arc::new(repo),
            }),
            load_generation: AtomicU64::new(0),
            search_generation: AtomicU64::new(0),
            activity_generation: AtomicU64::new(0),
            activity: Mutex::new(ActivityCache::default()),
            _watchers: watchers,
            fetcher,
        }
    }

    /// The repository, with the configuration it has now: gix reads it only when opening, so the
    /// repository is opened again after a new remote, `git push -u` and the like.
    pub fn handle(&self) -> Arc<gix::ThreadSafeRepository> {
        let mut open = self
            .repo
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let config = ConfigStamp::of(&open.handle);
        if config != open.config {
            // A configuration caught halfway through an edit: what was read before stays.
            let repo = open.handle.to_thread_local();
            match gix::open(repo.workdir().unwrap_or_else(|| repo.git_dir())) {
                Ok(repo) => {
                    open.handle = Arc::new(repo.into_sync());
                    open.config = config;
                }
                Err(err) => tracing::warn!(%err, "could not read the configuration again"),
            }
        }
        Arc::clone(&open.handle)
    }

    /// A handle on the repository for the current thread, for one command.
    pub fn repo(&self) -> gix::Repository {
        crate::git::shallow::open(&self.handle())
    }

    /// Starts a new load, invalidating any load already running on this session.
    pub fn begin_load(&self) -> u64 {
        self.load_generation.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn is_current_load(&self, generation: u64) -> bool {
        self.load_generation.load(Ordering::SeqCst) == generation
    }

    /// Starts a new search, stopping any search already running on this session.
    pub fn begin_search(&self) -> u64 {
        self.search_generation.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn is_current_search(&self, generation: u64) -> bool {
        self.search_generation.load(Ordering::SeqCst) == generation
    }

    /// Starts reading the changed files, stopping a read already running on this session.
    pub fn begin_activity(&self) -> u64 {
        self.activity_generation.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn is_current_activity(&self, generation: u64) -> bool {
        self.activity_generation.load(Ordering::SeqCst) == generation
    }

    fn cancel_loads(&self) {
        self.load_generation.fetch_add(1, Ordering::SeqCst);
        self.search_generation.fetch_add(1, Ordering::SeqCst);
        self.activity_generation.fetch_add(1, Ordering::SeqCst);
    }
}

pub struct AppState {
    sessions: Mutex<HashMap<String, Arc<RepoSession>>>,
    next_id: AtomicU64,
    cache_dir: PathBuf,
}

impl AppState {
    pub fn new(cache_dir: PathBuf) -> Self {
        Self {
            sessions: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(0),
            cache_dir,
        }
    }

    /// Where graph caches are written.
    pub fn cache_dir(&self) -> &Path {
        &self.cache_dir
    }

    pub fn next_session_id(&self) -> String {
        format!("s{}", self.next_id.fetch_add(1, Ordering::SeqCst) + 1)
    }

    pub fn insert(
        &self,
        id: String,
        repo: gix::ThreadSafeRepository,
        watchers: Vec<RepoWatcher>,
        fetcher: Fetcher,
    ) {
        self.lock()
            .insert(id, Arc::new(RepoSession::new(repo, watchers, fetcher)));
    }

    pub fn get(&self, id: &str) -> Result<Arc<RepoSession>, AppError> {
        self.lock()
            .get(id)
            .cloned()
            .ok_or_else(|| AppError::SessionNotFound(id.to_owned()))
    }

    pub fn remove(&self, id: &str) {
        if let Some(session) = self.lock().remove(id) {
            session.cancel_loads();
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, Arc<RepoSession>>> {
        // A poisoned lock only means another thread panicked mid-insert/remove;
        // the map itself is still consistent.
        self.sessions
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}
