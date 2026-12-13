use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::moved::commit_moves;

fn fixture(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/moved.sh");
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

fn head(dir: &Path) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["rev-parse", "HEAD"])
        .output()
        .unwrap();
    String::from_utf8(out.stdout).unwrap().trim().to_owned()
}

#[test]
fn moves_inside_a_file_and_to_another_file_are_found() {
    let dir = fixture("moves_inside_a_file_and_to_another_file_are_found");
    let repo = gix::open(&dir).unwrap();

    let moves = commit_moves(&repo, &head(&dir), None).unwrap();

    let lib = moves.iter().find(|m| m.path == "lib.rs").unwrap();
    let util = moves.iter().find(|m| m.path == "util.rs").unwrap();
    // `first` (old lines 1-3) went to the end of lib.rs (new lines 8-10; the diff keeps its
    // closing brace as context)...
    let first: Vec<_> = lib
        .removed
        .iter()
        .filter(|l| l.other_path == "lib.rs")
        .map(|l| (l.no, l.other_no))
        .collect();
    assert_eq!(first, [(1, 8), (2, 9), (3, 10)]);
    // ...and `second` (old lines 13-15) into util.rs (new lines 2-4), despite the new indentation.
    let second: Vec<_> = lib
        .removed
        .iter()
        .filter(|l| l.other_path == "util.rs")
        .map(|l| (l.no, l.other_no))
        .collect();
    assert_eq!(second, [(13, 2), (14, 3), (15, 4)]);
    assert!(util.removed.is_empty());
    assert_eq!(
        util.added.iter().map(|l| l.no).collect::<Vec<_>>(),
        [2, 3, 4]
    );
    assert!(util.added[0].block_start);
    // The edited line of `middle` is a plain change, not a move.
    assert!(lib.added.iter().all(|l| l.no != 3));
}

#[test]
fn a_root_commit_has_no_moves() {
    let dir = fixture("a_root_commit_has_no_moves");
    let repo = gix::open(&dir).unwrap();
    let out = Command::new("git")
        .arg("-C")
        .arg(&dir)
        .args(["rev-parse", "HEAD~1"])
        .output()
        .unwrap();
    let root = String::from_utf8(out.stdout).unwrap().trim().to_owned();
    assert!(commit_moves(&repo, &root, None).unwrap().is_empty());
}
