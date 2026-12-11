use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::line_history::line_history;

fn scratch(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    dir
}

fn run_fixture(script: &str, dir: &Path) {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures")
        .join(script);
    let status = Command::new("sh")
        .arg(path)
        .arg(dir)
        .status()
        .expect("failed to run fixture script");
    assert!(status.success(), "{script} failed");
}

fn head(repo: &gix::Repository) -> String {
    repo.head_id().unwrap().to_string()
}

#[test]
fn history_of_lines_follows_the_file_across_a_rename() {
    let dir = scratch("line-history-rename");
    run_fixture("renames.sh", &dir);
    let repo = gix::open(&dir).unwrap();

    let history = line_history(&repo, &head(&repo), "new.txt", 2, 2).unwrap();

    let summaries: Vec<(&str, &str)> = history
        .changes
        .iter()
        .map(|c| (c.commit.summary.as_str(), c.diff.path.as_str()))
        .collect();
    assert_eq!(summaries, [("edit", "old.txt"), ("create", "old.txt")]);
    assert!(!history.truncated);
    let added: Vec<&str> = history.changes[0].diff.hunks[0]
        .lines
        .iter()
        .filter(|l| l.new_no.is_some() && l.old_no.is_none())
        .map(|l| l.text.as_str())
        .collect();
    assert_eq!(added, ["B"]);
}

#[test]
fn history_of_the_last_line_names_the_commit_that_added_it() {
    let dir = scratch("line-history-last");
    run_fixture("renames.sh", &dir);
    let repo = gix::open(&dir).unwrap();

    let history = line_history(&repo, &head(&repo), "new.txt", 4, 4).unwrap();

    assert_eq!(history.changes.len(), 1);
    assert_eq!(history.changes[0].commit.summary, "after");
    assert_eq!(history.changes[0].diff.path, "new.txt");
}

#[test]
fn a_range_past_the_end_of_the_file_is_an_error() {
    let dir = scratch("line-history-range");
    run_fixture("renames.sh", &dir);
    let repo = gix::open(&dir).unwrap();

    assert!(line_history(&repo, &head(&repo), "new.txt", 9, 10).is_err());
    assert!(line_history(&repo, &head(&repo), "new.txt", 3, 2).is_err());
}
