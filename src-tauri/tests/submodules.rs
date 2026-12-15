use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::diff::commit_details;
use git_sea_lib::git::submodule::{submodule_change, submodule_repo};

fn fixture(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/submodules.sh");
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

fn git(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .unwrap();
    assert!(out.status.success());
    String::from_utf8(out.stdout).unwrap().trim().to_owned()
}

fn commit_named(dir: &Path, summary: &str) -> String {
    git(
        dir,
        &[
            "log",
            "--all",
            "--format=%H",
            "--grep",
            &format!("^{summary}$"),
        ],
    )
}

fn summaries(commits: &[git_sea_lib::git::submodule::SubmoduleCommit]) -> Vec<&str> {
    commits.iter().map(|c| c.summary.as_str()).collect()
}

#[test]
fn a_moved_pointer_lists_the_commits_it_brings_and_drops() {
    let root = fixture("moved");
    let dir = root.join("super");
    let repo = gix::open(&dir).unwrap();

    let bump = commit_named(&dir, "bump lib");
    let change = submodule_change(&repo, &bump, "deps/lib", None, None).unwrap();
    assert_eq!(summaries(&change.added), ["l3", "l2"]);
    assert!(change.removed.is_empty());
    assert!(!change.missing && !change.truncated);
    assert_eq!(
        PathBuf::from(change.repo_path.unwrap())
            .canonicalize()
            .unwrap(),
        dir.join("deps/lib").canonicalize().unwrap()
    );
    assert_eq!(change.added[0].author, "Fixture");

    let rewind = commit_named(&dir, "rewind lib");
    let change = submodule_change(&repo, &rewind, "deps/lib", None, None).unwrap();
    assert!(change.added.is_empty());
    assert_eq!(summaries(&change.removed), ["l3"]);

    // Against another base: from "add lib" (l1) to "rewind lib" (l2).
    let add = commit_named(&dir, "add lib");
    let change = submodule_change(&repo, &rewind, "deps/lib", None, Some(&add)).unwrap();
    assert_eq!(summaries(&change.added), ["l2"]);
}

#[test]
fn an_added_or_removed_submodule_has_one_side() {
    let root = fixture("sides");
    let dir = root.join("super");
    let repo = gix::open(&dir).unwrap();

    let add = commit_named(&dir, "add lib");
    let change = submodule_change(&repo, &add, "deps/lib", None, None).unwrap();
    assert_eq!(change.old_id, None);
    assert!(change.repo_path.is_some());
    assert!(change.added.is_empty() && !change.missing);

    let drop = commit_named(&dir, "drop lib");
    let change = submodule_change(&repo, &drop, "deps/lib", None, None).unwrap();
    assert_eq!(change.new_id, None);
    assert!(change.old_id.is_some());
    assert!(change.added.is_empty() && change.removed.is_empty());
}

#[test]
fn a_pointer_to_a_commit_not_here_is_missing() {
    let root = fixture("missing");
    let dir = root.join("super");
    let repo = gix::open(&dir).unwrap();

    let vendor = commit_named(&dir, "add vendor");
    let change = submodule_change(&repo, &vendor, "vendor", None, None).unwrap();
    assert_eq!(
        change.new_id.as_deref(),
        Some("1111111111111111111111111111111111111111")
    );
    // Nothing was ever cloned at "vendor".
    assert_eq!(change.repo_path, None);
    assert!(change.added.is_empty());
}

#[test]
fn the_repository_is_found_by_the_submodule_name() {
    let root = fixture("repo");
    let dir = root.join("super");
    let repo = gix::open(&dir).unwrap();
    // Checked out: the working copy.
    let found = submodule_repo(&repo, "deps/lib").unwrap();
    assert_eq!(
        found.canonicalize().unwrap(),
        dir.join("deps/lib").canonicalize().unwrap()
    );
    assert_eq!(submodule_repo(&repo, "vendor"), None);
    assert_eq!(submodule_repo(&repo, "../lib"), None);
    assert_eq!(submodule_repo(&repo, "/tmp"), None);

    // Not checked out any more: its repository under .git/modules/<name>.
    std::fs::remove_dir_all(dir.join("deps/lib")).unwrap();
    let found = submodule_repo(&repo, "deps/lib").unwrap();
    assert_eq!(
        found.canonicalize().unwrap(),
        dir.join(".git/modules/libmod").canonicalize().unwrap()
    );
}

#[test]
fn the_file_list_marks_submodules() {
    let root = fixture("files");
    let dir = root.join("super");
    let repo = gix::open(&dir).unwrap();
    let bump = commit_named(&dir, "bump lib");
    let details = commit_details(&repo, &bump, None).unwrap();
    assert_eq!(details.files.len(), 1);
    assert!(details.files[0].submodule);

    let root_commit = commit_named(&dir, "root");
    let details = commit_details(&repo, &root_commit, None).unwrap();
    assert!(!details.files[0].submodule);
}
