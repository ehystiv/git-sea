//! Keeps the remote branches up to date: `git fetch` when a repository opens, then every few
//! minutes. The only thing the app writes to a repository, and only what a fetch writes: remote
//! branches (`refs/remotes/…`), tags and objects. Local branches, the index and the files are never
//! touched. New remote refs reach the graph through the ref watcher, like any other change.
//!
//! It runs the system `git` rather than gix, so the user's own credentials work as they do in a
//! terminal (ssh-agent, the Keychain, credential helpers); it never asks for one.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use specta::Type;

use crate::git::upstream::{Upstream, list_upstreams};

/// Time between two fetches.
pub const INTERVAL: Duration = Duration::from_secs(180);
/// Whether fetches start by themselves (at open and every `INTERVAL`). When off, only a fetch
/// asked for with `Fetcher::fetch_now` runs. Set from the frontend's setting.
static AUTOMATIC: AtomicBool = AtomicBool::new(true);

/// Turns the automatic fetches on or off for every open and future session.
pub fn set_automatic(on: bool) {
    AUTOMATIC.store(on, Ordering::Relaxed);
}

pub fn is_automatic() -> bool {
    AUTOMATIC.load(Ordering::Relaxed)
}

/// A fetch still running after this long is stopped (a network that hangs, a server that stalls).
const TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Debug, Clone, Default, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FetchState {
    /// False when the repository has no remotes: there is nothing to fetch.
    pub has_remotes: bool,
    pub running: bool,
    /// When the last fetch ended well, in milliseconds since the Unix epoch.
    pub last_success_ms: Option<f64>,
    /// Why the last fetch failed; cleared by the next one that works.
    pub last_error: Option<String>,
    /// Upstreams of local branches that the last successful fetch moved, with what it brought.
    pub new_commits: Vec<FetchedBranch>,
}

/// An upstream of a local branch that a fetch moved: someone pushed to the branch you follow.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FetchedBranch {
    /// Short name of the local branch (`main`).
    pub branch: String,
    /// Short name of its remote-tracking branch (`origin/main`).
    pub upstream: String,
    /// Commits the new tip has and the old one had not, at most `MAX_COUNTED`.
    pub commits: u32,
}

/// Counting stops here: a notification says "1000 new commits" at most.
pub const MAX_COUNTED: u32 = 1000;

/// Fetches in the background for as long as it lives.
pub struct Fetcher {
    state: Arc<Mutex<FetchState>>,
    /// Wakes the thread for a fetch now; dropping it stops the thread.
    wake: Sender<()>,
}

impl Fetcher {
    /// Starts fetching `repo` now and then every `INTERVAL`, while automatic fetches are on.
    /// `on_change` runs (on the background thread) whenever the state changes: a fetch starts or
    /// ends.
    pub fn start(repo: &gix::Repository, on_change: impl Fn() + Send + 'static) -> Self {
        let state = Arc::new(Mutex::new(FetchState {
            has_remotes: has_remotes(repo),
            ..FetchState::default()
        }));
        let (wake, rx) = mpsc::channel::<()>();
        let dir = repo
            .workdir()
            .unwrap_or_else(|| repo.git_dir())
            .to_path_buf();
        let shared = Arc::clone(&state);
        thread::spawn(move || {
            let mut asked = false;
            loop {
                // A remote can be added or removed while the repository is open.
                if let Ok(repo) = gix::open(&dir) {
                    let now = has_remotes(&repo);
                    let before = std::mem::replace(&mut lock(&shared).has_remotes, now);
                    if now != before {
                        on_change();
                    }
                }
                if lock(&shared).has_remotes && (asked || is_automatic()) {
                    run_once(&dir, &shared, &on_change);
                }
                match rx.recv_timeout(INTERVAL) {
                    Ok(()) => {
                        // Several requests while one was running make a single fetch.
                        while rx.try_recv().is_ok() {}
                        asked = true;
                    }
                    Err(RecvTimeoutError::Timeout) => asked = false,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
        });
        Self { state, wake }
    }

    pub fn state(&self) -> FetchState {
        lock(&self.state).clone()
    }

    /// Fetches now instead of waiting for the next round.
    pub fn fetch_now(&self) {
        let _ = self.wake.send(());
    }
}

fn has_remotes(repo: &gix::Repository) -> bool {
    !repo.remote_names().is_empty()
}

fn lock(state: &Mutex<FetchState>) -> std::sync::MutexGuard<'_, FetchState> {
    state.lock().unwrap_or_else(PoisonError::into_inner)
}

fn run_once(dir: &Path, state: &Mutex<FetchState>, on_change: &impl Fn()) {
    lock(state).running = true;
    on_change();
    let before = upstream_tips(dir);
    let result = fetch(dir);
    {
        let mut state = lock(state);
        state.running = false;
        match result {
            Ok(()) => {
                state.last_error = None;
                state.last_success_ms = Some(now_ms());
                state.new_commits = fetched_branches(dir, &before);
            }
            Err(message) => {
                tracing::info!(%message, "fetch failed");
                state.last_error = Some(message);
            }
        }
    }
    on_change();
}

/// The tip of each upstream (remote-tracking branch) of a local branch, as it is now. Branches
/// that follow another local branch are left out: a fetch never moves them.
pub fn upstream_tips(dir: &Path) -> Vec<(Upstream, gix::ObjectId)> {
    let Ok(repo) = gix::open(dir) else {
        return Vec::new();
    };
    let Ok(upstreams) = list_upstreams(&repo) else {
        return Vec::new();
    };
    upstreams
        .into_iter()
        .filter_map(|u| {
            let id = remote_tip(&repo, &u.upstream)?;
            Some((u, id))
        })
        .collect()
}

/// The upstreams in `before` whose tip has moved since, with the commits the new tip brought.
/// A branch that was rewound (no new commits) or deleted is left out.
pub fn fetched_branches(dir: &Path, before: &[(Upstream, gix::ObjectId)]) -> Vec<FetchedBranch> {
    let Ok(repo) = gix::open(dir) else {
        return Vec::new();
    };
    before
        .iter()
        .filter_map(|(u, old)| {
            let new = remote_tip(&repo, &u.upstream)?;
            if new == *old {
                return None;
            }
            let commits = count_new(&repo, new, *old);
            (commits > 0).then(|| FetchedBranch {
                branch: u.branch.clone(),
                upstream: u.upstream.clone(),
                commits,
            })
        })
        .collect()
}

fn remote_tip(repo: &gix::Repository, upstream: &str) -> Option<gix::ObjectId> {
    let name = format!("refs/remotes/{upstream}");
    let mut reference = repo.try_find_reference(name.as_str()).ok()??;
    reference.peel_to_id().ok().map(|id| id.detach())
}

/// Commits reachable from `tip` and not from `old`, at most `MAX_COUNTED`.
fn count_new(repo: &gix::Repository, tip: gix::ObjectId, old: gix::ObjectId) -> u32 {
    let Ok(walk) = repo.rev_walk([tip]).with_hidden([old]).all() else {
        return 0;
    };
    let mut count = 0;
    for info in walk {
        if info.is_err() || count == MAX_COUNTED {
            break;
        }
        count += 1;
    }
    count
}

fn now_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0.0, |d| d.as_millis() as f64)
}

/// `git fetch --all` in `dir`. The error is what git said, or why it could not run.
pub fn fetch(dir: &Path) -> Result<(), String> {
    let git = find_git().ok_or_else(|| crate::i18n::tr("git not found", "git non trovato"))?;
    let mut child = crate::process::command(git)
        .arg("-C")
        .arg(dir)
        .args(["fetch", "--all", "--quiet", "--no-write-fetch-head"])
        // Never wait for a password nobody can type: fail instead.
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GCM_INTERACTIVE", "never")
        .env("SSH_ASKPASS_REQUIRE", "never")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;

    // Read while git runs, so it never blocks on a full pipe.
    let stderr = child.stderr.take();
    let reader = thread::spawn(move || {
        let mut bytes = Vec::new();
        if let Some(mut pipe) = stderr {
            let _ = std::io::Read::read_to_end(&mut pipe, &mut bytes);
        }
        bytes
    });

    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if started.elapsed() > TIMEOUT {
            let _ = child.kill();
            let _ = child.wait();
            return Err(crate::i18n::tr("timed out", "tempo scaduto"));
        }
        thread::sleep(Duration::from_millis(200));
    };
    if status.success() {
        return Ok(());
    }
    let bytes = reader.join().unwrap_or_default();
    let stderr = String::from_utf8_lossy(&bytes);
    // git ends with the line that matters ("fatal: Could not read from remote repository.").
    let last = stderr.lines().rev().find(|l| !l.trim().is_empty());
    Err(last.map_or_else(
        || crate::i18n::tr("git fetch failed", "git fetch non riuscito"),
        |line| line.trim().to_owned(),
    ))
}

/// `git --version` of the git the fetch uses, like "git version 2.47.1".
pub fn git_version() -> Option<String> {
    let output = crate::process::command(find_git()?)
        .arg("--version")
        .stdin(Stdio::null())
        .output()
        .ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_string())
}

/// The `git` to run. On macOS `/usr/bin/git` is only a stub until the developer tools are
/// installed, and running it then opens an installation dialog: it is used only when they are.
pub(crate) fn find_git() -> Option<PathBuf> {
    crate::process::candidates("git").find(|git| {
        !(cfg!(target_os = "macos") && git == Path::new("/usr/bin/git") && !developer_tools())
    })
}

fn developer_tools() -> bool {
    Command::new("/usr/bin/xcode-select")
        .arg("-p")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}
