use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::worktrees::{WorktreeEntry, list_worktrees};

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

fn rev(dir: &Path, spec: &str) -> String {
    let out = Command::new("git")
        .args(["rev-parse", spec])
        .current_dir(dir)
        .output()
        .unwrap();
    String::from_utf8(out.stdout).unwrap().trim().to_string()
}

fn names(entries: &[WorktreeEntry]) -> Vec<String> {
    entries
        .iter()
        .map(|e| {
            Path::new(&e.path)
                .file_name()
                .unwrap()
                .to_string_lossy()
                .into_owned()
        })
        .collect()
}

#[test]
fn lists_the_linked_worktrees_of_the_main_one() {
    let dir = scratch("worktrees-main");
    run_fixture("worktrees.sh", &dir);
    let repo = gix::open(dir.join("main")).unwrap();

    let entries = list_worktrees(&repo).unwrap();

    assert_eq!(names(&entries), ["detached", "feature", "gone"]);
    let [detached, feature, gone] = &entries[..] else {
        panic!("three worktrees expected");
    };
    assert_eq!(detached.branch, None);
    assert_eq!(
        detached.head.as_deref(),
        Some(rev(&dir.join("main"), "HEAD~1").as_str())
    );
    assert!(detached.locked && !detached.missing && !detached.main);

    assert_eq!(feature.branch.as_deref(), Some("feature"));
    assert_eq!(
        feature.head.as_deref(),
        Some(rev(&dir.join("main"), "HEAD").as_str())
    );
    assert!(!feature.locked && !feature.missing);

    assert_eq!(gone.branch.as_deref(), Some("gone"));
    assert!(gone.missing);
}

#[test]
fn from_a_linked_worktree_lists_the_main_one_first_and_not_itself() {
    let dir = scratch("worktrees-linked");
    run_fixture("worktrees.sh", &dir);
    let repo = gix::open(dir.join("feature")).unwrap();

    let entries = list_worktrees(&repo).unwrap();

    assert_eq!(names(&entries), ["main", "detached", "gone"]);
    let main = &entries[0];
    assert!(main.main && !main.bare && !main.missing);
    assert_eq!(main.branch.as_deref(), Some("main"));
}

#[test]
fn a_repository_without_linked_worktrees_has_none() {
    let dir = scratch("worktrees-none");
    run_fixture("reflog.sh", &dir);
    let repo = gix::open(&dir).unwrap();

    assert!(list_worktrees(&repo).unwrap().is_empty());
}
