use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::ci::remote::main_remote;
use git_sea_lib::git::fetch::{Fetcher, set_automatic};
use git_sea_lib::git::repo;
use git_sea_lib::session::AppState;

fn git(dir: &Path, args: &[&str]) {
    let status = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .status()
        .unwrap();
    assert!(status.success(), "git {args:?}");
}

fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

/// Opens `dir` in a session, then adds a remote to it.
fn follows_a_new_remote(dir: &Path) {
    set_automatic(false);
    let (_, handle) = repo::open(dir, "s1".into()).unwrap();
    let fetcher = Fetcher::start(&handle.to_thread_local(), || ());
    let state = AppState::new(dir.join("cache"));
    state.insert("s1".into(), handle, Vec::new(), fetcher);
    let session = state.get("s1").unwrap();
    assert!(main_remote(&session.repo()).is_none());

    git(
        dir,
        &["remote", "add", "origin", "git@github.com:owner/repo.git"],
    );
    let remote = main_remote(&session.repo()).unwrap();
    assert_eq!(remote.path, "owner/repo");
    // Nothing changed since: the same handle is used again.
    assert!(std::sync::Arc::ptr_eq(&session.handle(), &session.handle()));
    let workdir = session.repo().workdir().unwrap().canonicalize().unwrap();
    assert_eq!(workdir, dir.canonicalize().unwrap());
}

#[test]
fn an_open_repository_follows_changes_to_its_configuration() {
    let dir = scratch("session-config");
    git(&dir, &["init", "-q", "-b", "main"]);
    follows_a_new_remote(&dir);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn an_open_linked_worktree_follows_them_too() {
    let dir = scratch("session-linked");
    let main = dir.join("main");
    std::fs::create_dir(&main).unwrap();
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/linear.sh");
    let status = Command::new("sh")
        .arg(script)
        .arg(&main)
        .arg("2")
        .status()
        .unwrap();
    assert!(status.success());
    git(&main, &["worktree", "add", "-q", "../linked"]);
    follows_a_new_remote(&dir.join("linked"));
    let _ = std::fs::remove_dir_all(&dir);
}
