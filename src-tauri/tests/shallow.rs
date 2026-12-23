use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;

use git_sea_lib::cache::Fingerprint;
use git_sea_lib::git::commits::{CommitSummary, collect_refs, stream_commits};
use git_sea_lib::git::search::{SearchField, search_commits};
use git_sea_lib::git::{activity, blame, diff, shallow};

/// The directory holding the repositories `full` and `clone` (see shallow.sh).
fn fixture(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/shallow.sh");
    assert!(
        Command::new("sh")
            .arg(script)
            .arg(&dir)
            .status()
            .unwrap()
            .success()
    );
    dir
}

fn open(dir: &Path) -> gix::Repository {
    shallow::open(&gix::open(dir).unwrap().into_sync())
}

fn walk(repo: &gix::Repository) -> Vec<CommitSummary> {
    let mut commits = Vec::new();
    let tips = collect_refs(repo).unwrap().tips;
    stream_commits(repo, tips, &|| false, &mut |chunk, _| {
        commits.extend(chunk);
        true
    })
    .unwrap();
    commits
}

fn summaries(commits: &[CommitSummary]) -> Vec<&str> {
    commits.iter().map(|c| c.summary.as_str()).collect()
}

#[test]
fn the_history_of_a_shallow_clone_ends_at_its_boundary() {
    let dir = fixture("shallow-walk");
    let commits = walk(&open(&dir.join("clone")));
    assert_eq!(summaries(&commits), ["commit 5", "commit 4"]);
    assert_eq!(commits[0].parents, [commits[1].id.clone()]);
    assert!(commits[1].parents.is_empty());

    // A full clone is read as it is.
    let full = open(&dir.join("full"));
    assert_eq!(walk(&full).len(), 5);
    assert!(shallow::boundary(&full).is_empty());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn the_commit_at_the_boundary_shows_all_its_files_as_added() {
    let dir = fixture("shallow-details");
    let repo = open(&dir.join("clone"));
    let commits = walk(&repo);
    let (last, boundary) = (&commits[0].id, &commits[1].id);

    let details = diff::commit_details(&repo, boundary, None).unwrap();
    assert_eq!(details.compared_with, None);
    assert_eq!(details.files[0].status, diff::ChangeStatus::Added);
    assert_eq!(details.files[0].additions, Some(4));
    let file = diff::file_diff(&repo, boundary, "f.txt", None, None).unwrap();
    assert_eq!(file.hunks[0].lines.len(), 4);

    let blamed = blame::blame_file(&repo, last, "f.txt").unwrap();
    assert_eq!(blamed.lines.len(), 5);
    assert_eq!(blamed.hunks[0].commit, *boundary);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn searches_and_statistics_work_in_a_shallow_clone() {
    let dir = fixture("shallow-search");
    let repo = open(&dir.join("clone"));
    let tips = collect_refs(&repo).unwrap().tips;
    for (field, text, found) in [
        (SearchField::Message, "commit 4", 1),
        (SearchField::Path, "f.txt", 2),
        (SearchField::Diff, "line 2", 1),
    ] {
        let result = search_commits(&repo, tips.clone(), field, text, &|| false).unwrap();
        assert_eq!(result.ids.len(), found, "{text}");
    }
    let handle = gix::open(dir.join("clone")).unwrap().into_sync();
    let activity = activity::file_activity(
        &handle,
        tips,
        &Mutex::default(),
        true,
        &|| false,
        &|_, _| (),
    )
    .unwrap()
    .unwrap();
    assert_eq!(activity.commits.len(), 2);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn downloading_the_rest_of_the_history_shows_it() {
    let dir = fixture("shallow-deepen");
    let clone = dir.join("clone");
    let fingerprint = |repo: &gix::Repository| {
        Fingerprint::of(&collect_refs(repo).unwrap().labels).with_shallow(&shallow::boundary(repo))
    };
    // The same handle, as in an open tab.
    let handle = gix::open(&clone).unwrap().into_sync();
    let repo = shallow::open(&handle);
    assert_eq!(walk(&repo).len(), 2);
    let before = fingerprint(&repo);
    let status = Command::new("git")
        .arg("-C")
        .arg(&clone)
        .args(["fetch", "-q", "--unshallow"])
        .status()
        .unwrap();
    assert!(status.success());

    let repo = shallow::open(&handle);
    assert_eq!(walk(&repo).len(), 5);
    assert_ne!(fingerprint(&repo), before);
    let _ = std::fs::remove_dir_all(&dir);
}
