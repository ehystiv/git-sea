//! The signature of a commit (`git commit -S`): whether there is one, of which kind (GPG, SSH or
//! X.509), and whether it checks out against the user's keys.
//!
//! The kind is read from the commit's `gpgsig` header with gix. Checking it needs the user's
//! keyring (GPG), allowed signers file (SSH) or certificates (X.509), which only git and the
//! programs it is configured with know how to use, so the check runs the system `git` with
//! `%G?`. Nothing is written to the repository.

use std::path::Path;
use std::process::Stdio;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use specta::Type;

use crate::error::AppError;
use crate::git::diff::{git, parse_id};

/// A check still running after this long is stopped (a keyserver that hangs, a stuck agent).
const TIMEOUT: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum SignatureKind {
    Gpg,
    Ssh,
    X509,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum SignatureStatus {
    /// The commit has no signature.
    Unsigned,
    /// Good signature from a key the user trusts.
    Good,
    /// Good signature, but from a key whose owner is not known to be trusted.
    Untrusted,
    /// Good signature made by a key, or with a signature, that has expired.
    Expired,
    /// Good signature made by a key that has been revoked.
    Revoked,
    /// The signature does not match the commit.
    Bad,
    /// The signature could not be checked: missing key, no gpg/ssh-keygen, no allowed signers
    /// file, or git not found.
    Unchecked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitSignature {
    /// `None` when the commit is not signed.
    pub kind: Option<SignatureKind>,
    pub status: SignatureStatus,
    /// Who signed, as the key says (`%GS`), when known.
    pub signer: Option<String>,
    /// The key that signed (`%GK`): a GPG key id or an SSH fingerprint, when known.
    pub key: Option<String>,
}

impl CommitSignature {
    fn unsigned() -> Self {
        Self {
            kind: None,
            status: SignatureStatus::Unsigned,
            signer: None,
            key: None,
        }
    }
}

/// The kind of signature from its armored text.
pub fn kind_of(signature: &[u8]) -> SignatureKind {
    let text = String::from_utf8_lossy(signature);
    let text = text.trim_start();
    if text.starts_with("-----BEGIN SSH SIGNATURE-----") {
        SignatureKind::Ssh
    } else if text.starts_with("-----BEGIN SIGNED MESSAGE-----") {
        SignatureKind::X509
    } else {
        SignatureKind::Gpg
    }
}

/// The status from git's `%G?` letter. `N` ("no signature") for a commit that has one means git
/// could not read it, so it counts as unchecked.
pub fn status_of(letter: &str) -> SignatureStatus {
    match letter.trim() {
        "G" => SignatureStatus::Good,
        "U" => SignatureStatus::Untrusted,
        "X" | "Y" => SignatureStatus::Expired,
        "R" => SignatureStatus::Revoked,
        "B" => SignatureStatus::Bad,
        _ => SignatureStatus::Unchecked,
    }
}

/// Parses the output of `--format=%G?%x00%GS%x00%GK` for a signed commit of `kind`.
pub fn parse_check(kind: SignatureKind, output: &str) -> CommitSignature {
    let mut fields = output.trim_end_matches(['\n', '\r']).split('\0');
    let status = status_of(fields.next().unwrap_or_default());
    let text = |field: Option<&str>| {
        field
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
    };
    let signer = text(fields.next());
    let key = text(fields.next());
    CommitSignature {
        kind: Some(kind),
        status,
        signer,
        key,
    }
}

/// The signature of `commit_id`, checked with the system git when there is one.
pub fn commit_signature(
    repo: &gix::Repository,
    commit_id: &str,
) -> Result<CommitSignature, AppError> {
    let id = parse_id(commit_id)?;
    let commit = repo.find_commit(id).map_err(git)?;
    let Some((signature, _)) = commit.signature().map_err(git)? else {
        return Ok(CommitSignature::unsigned());
    };
    let kind = kind_of(&signature);
    let dir = repo.workdir().unwrap_or_else(|| repo.git_dir());
    Ok(match check(dir, &id.to_string()) {
        Some(output) => parse_check(kind, &output),
        None => CommitSignature {
            kind: Some(kind),
            status: SignatureStatus::Unchecked,
            signer: None,
            key: None,
        },
    })
}

/// What `git log -1 --format=%G?…` prints for the commit, or `None` when git could not run or
/// took too long.
fn check(dir: &Path, id: &str) -> Option<String> {
    let git = crate::git::fetch::find_git()?;
    let mut child = crate::process::command(git)
        .arg("-C")
        .arg(dir)
        .args([
            "-c",
            "log.showSignature=false",
            "log",
            "-1",
            "--no-walk",
            "--format=%G?%x00%GS%x00%GK",
            id,
            "--",
        ])
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().ok()? {
            break status;
        }
        if started.elapsed() > TIMEOUT {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        thread::sleep(Duration::from_millis(20));
    };
    if !status.success() {
        return None;
    }
    let mut stdout = Vec::new();
    std::io::Read::read_to_end(&mut child.stdout.take()?, &mut stdout).ok()?;
    Some(String::from_utf8_lossy(&stdout).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kind_comes_from_the_armor() {
        assert_eq!(
            kind_of(b"-----BEGIN PGP SIGNATURE-----\n\nabc"),
            SignatureKind::Gpg
        );
        assert_eq!(
            kind_of(b"-----BEGIN SSH SIGNATURE-----\nabc"),
            SignatureKind::Ssh
        );
        assert_eq!(
            kind_of(b"-----BEGIN SIGNED MESSAGE-----\nabc"),
            SignatureKind::X509
        );
    }

    #[test]
    fn letters_map_to_statuses() {
        assert_eq!(status_of("G"), SignatureStatus::Good);
        assert_eq!(status_of("U"), SignatureStatus::Untrusted);
        assert_eq!(status_of("X"), SignatureStatus::Expired);
        assert_eq!(status_of("Y"), SignatureStatus::Expired);
        assert_eq!(status_of("R"), SignatureStatus::Revoked);
        assert_eq!(status_of("B"), SignatureStatus::Bad);
        assert_eq!(status_of("E"), SignatureStatus::Unchecked);
        assert_eq!(status_of("N"), SignatureStatus::Unchecked);
        assert_eq!(status_of(""), SignatureStatus::Unchecked);
    }

    #[test]
    fn check_output_is_parsed() {
        let parsed = parse_check(SignatureKind::Gpg, "G\0Ada <ada@example.com>\0ABCDEF01\n");
        assert_eq!(parsed.status, SignatureStatus::Good);
        assert_eq!(parsed.signer.as_deref(), Some("Ada <ada@example.com>"));
        assert_eq!(parsed.key.as_deref(), Some("ABCDEF01"));

        let parsed = parse_check(SignatureKind::Ssh, "E\0\0\n");
        assert_eq!(parsed.kind, Some(SignatureKind::Ssh));
        assert_eq!(parsed.status, SignatureStatus::Unchecked);
        assert_eq!(parsed.signer, None);
        assert_eq!(parsed.key, None);
    }
}
