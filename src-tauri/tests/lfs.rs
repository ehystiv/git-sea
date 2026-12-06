use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::diff::{LfsChange, file_diff};
use git_sea_lib::git::tree::file_content;

fn fixture(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/lfs.sh");
    let status = Command::new("sh")
        .arg(script)
        .arg(&dir)
        .status()
        .expect("failed to run fixture script");
    assert!(status.success(), "lfs.sh failed");
    dir
}

fn rev(repo: &gix::Repository, spec: &str) -> String {
    repo.rev_parse_single(spec).unwrap().to_string()
}

#[test]
fn the_file_browser_shows_the_size_of_an_lfs_file_instead_of_its_pointer() {
    let dir = fixture("lfs-content");
    let repo = gix::open(&dir).unwrap();
    let head = rev(&repo, "HEAD");

    let model = file_content(&repo, &head, "model.bin").unwrap();
    assert_eq!(model.lfs_size, Some(2_097_152));
    assert!(model.lines.is_empty());

    let notes = file_content(&repo, &head, "notes.txt").unwrap();
    assert_eq!(notes.lfs_size, None);
    assert_eq!(notes.lines, ["plain text"]);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn the_diff_of_an_lfs_file_compares_sizes_without_hunks() {
    let dir = fixture("lfs-diff");
    let repo = gix::open(&dir).unwrap();

    let grow = file_diff(&repo, &rev(&repo, "HEAD"), "model.bin", None, None).unwrap();
    assert_eq!(
        grow.lfs,
        Some(LfsChange {
            old_size: Some(1_048_576),
            new_size: Some(2_097_152),
        })
    );
    assert!(grow.hunks.is_empty());

    let add = file_diff(&repo, &rev(&repo, "HEAD~1"), "model.bin", None, None).unwrap();
    assert_eq!(
        add.lfs,
        Some(LfsChange {
            old_size: None,
            new_size: Some(1_048_576),
        })
    );

    let notes = file_diff(&repo, &rev(&repo, "HEAD~1"), "notes.txt", None, None).unwrap();
    assert_eq!(notes.lfs, None);
    assert_eq!(notes.hunks.len(), 1);
    let _ = std::fs::remove_dir_all(&dir);
}
