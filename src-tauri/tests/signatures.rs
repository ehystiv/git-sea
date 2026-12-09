use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::signature::{SignatureKind, SignatureStatus, commit_signature};

fn fixture(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/signatures.sh");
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

fn commit_named(dir: &Path, summary: &str) -> String {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["log", "--format=%H", "--grep", &format!("^{summary}$")])
        .output()
        .unwrap();
    assert!(out.status.success());
    String::from_utf8(out.stdout).unwrap().trim().to_owned()
}

#[test]
fn an_unsigned_commit_has_no_signature() {
    let dir = fixture("an_unsigned_commit_has_no_signature");
    let repo = gix::open(&dir).unwrap();
    let signature = commit_signature(&repo, &commit_named(&dir, "plain")).unwrap();
    assert_eq!(signature.kind, None);
    assert_eq!(signature.status, SignatureStatus::Unsigned);
}

#[test]
fn a_signature_that_matches_nothing_is_not_good() {
    let dir = fixture("a_signature_that_matches_nothing_is_not_good");
    let repo = gix::open(&dir).unwrap();
    let signature = commit_signature(&repo, &commit_named(&dir, "forged")).unwrap();
    assert_eq!(signature.kind, Some(SignatureKind::Gpg));
    assert!(
        matches!(
            signature.status,
            SignatureStatus::Bad | SignatureStatus::Unchecked
        ),
        "{signature:?}"
    );
}

#[test]
fn an_ssh_signature_from_an_allowed_signer_is_good() {
    let dir = fixture("an_ssh_signature_from_an_allowed_signer_is_good");
    // Only where ssh-keygen and git could sign (git 2.34 or later).
    if !dir.join(".git/ssh-signed").exists() {
        return;
    }
    let repo = gix::open(&dir).unwrap();
    let signature = commit_signature(&repo, &commit_named(&dir, "ssh signed")).unwrap();
    assert_eq!(signature.kind, Some(SignatureKind::Ssh));
    assert_eq!(signature.status, SignatureStatus::Good, "{signature:?}");
    assert_eq!(signature.signer.as_deref(), Some("fixture@example.com"));
    assert!(signature.key.is_some_and(|k| k.starts_with("SHA256:")));
}
