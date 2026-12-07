use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::diff::commit_details;

fn fixture(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/notes.sh");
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
        &["log", "--format=%H", "--grep", &format!("^{summary}$")],
    )
}

fn note_of(dir: &Path, summary: &str) -> Option<String> {
    let repo = gix::open(dir).unwrap();
    commit_details(&repo, &commit_named(dir, summary), None)
        .unwrap()
        .note
}

#[test]
fn details_carry_the_note_of_the_commit() {
    let dir = fixture("details_carry_the_note_of_the_commit");
    assert_eq!(
        note_of(&dir, "noted").as_deref(),
        Some("Reviewed by Ada.\n\nDeployed on Friday.")
    );
    assert_eq!(note_of(&dir, "plain"), None);
}

#[test]
fn notes_in_fan_out_directories_are_found() {
    let dir = fixture("notes_in_fan_out_directories_are_found");
    assert_eq!(note_of(&dir, "fanned").as_deref(), Some("Fan-out note"));
    // The note written before the fan-out is still found at the top level.
    assert!(note_of(&dir, "noted").is_some());
}

#[test]
fn core_notes_ref_chooses_the_notes_ref() {
    let dir = fixture("core_notes_ref_chooses_the_notes_ref");
    assert_eq!(note_of(&dir, "custom"), None);
    git(&dir, &["config", "core.notesRef", "refs/notes/review"]);
    assert_eq!(note_of(&dir, "custom").as_deref(), Some("Only in review"));
    assert_eq!(note_of(&dir, "noted"), None);
}

#[test]
fn a_repository_without_notes_has_none() {
    let dir = fixture("a_repository_without_notes_has_none");
    git(&dir, &["update-ref", "-d", "refs/notes/commits"]);
    assert_eq!(note_of(&dir, "noted"), None);
}
