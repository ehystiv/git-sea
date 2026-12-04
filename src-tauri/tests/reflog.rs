use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::reflog::head_reflog;

fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

fn run_fixture(script: &str, dir: &Path) {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(script);
    assert!(
        Command::new("sh")
            .arg(path)
            .arg(dir)
            .status()
            .unwrap()
            .success()
    );
}

#[test]
fn marks_the_commit_dropped_by_a_reset_as_a_ghost() {
    let dir = scratch("reflog");
    run_fixture("reflog.sh", &dir);
    let repo = gix::open(&dir).unwrap();

    let entries = head_reflog(&repo).unwrap();

    let actions: Vec<&str> = entries.iter().map(|e| e.action.as_str()).collect();
    assert_eq!(
        actions,
        [
            "checkout",
            "commit",
            "checkout",
            "reset",
            "commit",
            "commit (initial)"
        ]
    );
    assert!(
        entries
            .iter()
            .enumerate()
            .all(|(n, e)| e.index as usize == n)
    );

    let ghosts: Vec<&str> = entries
        .iter()
        .filter(|e| e.ghost)
        .filter_map(|e| e.commit.as_ref().map(|c| c.summary.as_str()))
        .collect();
    assert_eq!(ghosts, ["dropped work"]);

    let reset = &entries[3];
    assert_eq!(reset.message, "moving to HEAD~1");
    assert_eq!(reset.previous.as_deref(), Some(entries[4].id.as_str()));
    assert_eq!(entries[5].previous, None);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_repository_without_reflog_gives_an_empty_list() {
    let dir = scratch("no-reflog");
    run_fixture("basic.sh", &dir);
    std::fs::remove_dir_all(dir.join(".git/logs")).unwrap();
    let repo = gix::open(&dir).unwrap();

    assert!(head_reflog(&repo).unwrap().is_empty());
    let _ = std::fs::remove_dir_all(&dir);
}
