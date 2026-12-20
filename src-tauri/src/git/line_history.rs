//! The history of a range of lines of a file (`git log -L`): every commit that changed those
//! lines, newest first, with the part of its diff that touches them. Renames are followed.
//!
//! gix has no equivalent of `-L`, so this runs the system `git`. `git log` only reads the
//! repository.

use std::io::Read;
use std::path::Path;
use std::process::Stdio;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use specta::Type;

use crate::error::AppError;
use crate::git::blame::BlameCommit;
use crate::git::diff::{DiffLine, FileDiff, Hunk, LineKind, parse_id};

/// At most this many commits are listed.
pub const MAX_COMMITS: usize = 200;
/// The output of git is read up to this size; the rest of the history is left out.
const MAX_OUTPUT_BYTES: usize = 8 * 1024 * 1024;
/// A history still being computed after this long is stopped.
const TIMEOUT: Duration = Duration::from_secs(30);
/// Starts the header line of each commit in git's output; diff lines never start with it.
const COMMIT_MARK: char = '\u{1}';

/// One commit that changed the lines.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LineChange {
    pub commit: BlameCommit,
    /// The part of the commit's diff that touches the lines; its path is the file's name in that
    /// commit (it differs when the file was renamed since).
    pub diff: FileDiff,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LineHistory {
    /// Newest first.
    pub changes: Vec<LineChange>,
    /// There are older changes that were left out (more than `MAX_COMMITS`, or too much output).
    pub truncated: bool,
}

/// The history of lines `start..=end` (1-based) of `path` as it is in `commit_id`.
pub fn line_history(
    repo: &gix::Repository,
    commit_id: &str,
    path: &str,
    start: u32,
    end: u32,
) -> Result<LineHistory, AppError> {
    let id = parse_id(commit_id)?;
    if start == 0 || end < start {
        return Err(AppError::Git(format!("invalid line range {start}-{end}")));
    }
    let dir = repo.workdir().unwrap_or_else(|| repo.git_dir());
    let (output, cut) = run_log(dir, &id.to_string(), path, start, end)?;
    let mut history = parse_log(&output, path);
    if cut && !history.changes.is_empty() {
        // The last commit may be incomplete.
        history.changes.pop();
    }
    history.truncated = cut || history.changes.len() > MAX_COMMITS;
    history.changes.truncate(MAX_COMMITS);
    Ok(history)
}

/// What `git log -L` prints, and whether it was cut at `MAX_OUTPUT_BYTES`.
fn run_log(
    dir: &Path,
    id: &str,
    path: &str,
    start: u32,
    end: u32,
) -> Result<(String, bool), AppError> {
    let git = crate::git::fetch::find_git()
        .ok_or_else(|| AppError::Git(crate::i18n::tr("git not found", "git non trovato")))?;
    let mut child = crate::process::command(git)
        .arg("-C")
        .arg(dir)
        .args([
            "-c",
            "log.showSignature=false",
            "-c",
            "core.quotePath=false",
            "-c",
            "diff.noprefix=false",
            "log",
            "--no-color",
            "--no-ext-diff",
            "--src-prefix=a/",
            "--dst-prefix=b/",
            "--format=%x01%H%x00%aN%x00%at%x00%s",
        ])
        // One more than shown, to know whether there are more.
        .arg(format!("--max-count={}", MAX_COMMITS + 1))
        .arg(format!("-L{start},{end}:{path}"))
        .arg(id)
        .env("GIT_TERMINAL_PROMPT", "0")
        // A partial clone must not download the blobs it lacks: the app does not change repositories.
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| AppError::Git(err.to_string()))?;

    // Read both pipes while git runs, so it never blocks on a full pipe.
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let out_reader = thread::spawn(move || {
        let mut buf = Vec::new();
        let mut cut = false;
        if let Some(stdout) = stdout {
            let _ = stdout
                .take(MAX_OUTPUT_BYTES as u64 + 1)
                .read_to_end(&mut buf);
            if buf.len() > MAX_OUTPUT_BYTES {
                buf.truncate(MAX_OUTPUT_BYTES);
                cut = true;
            }
        }
        (buf, cut)
    });
    let err_reader = thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(mut stderr) = stderr {
            let _ = stderr.read_to_end(&mut buf);
        }
        buf
    });

    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => {}
            Err(err) => return Err(AppError::Git(err.to_string())),
        }
        if started.elapsed() > TIMEOUT {
            let _ = child.kill();
            let _ = child.wait();
            break None;
        }
        thread::sleep(Duration::from_millis(20));
    };
    let (stdout, mut cut) = out_reader
        .join()
        .map_err(|_| AppError::Internal("reading git output failed".into()))?;
    let stderr = err_reader.join().unwrap_or_default();
    match status {
        // Stopped: what was read so far is shown, as a cut history.
        None => cut = true,
        // Killed by the reader closing its pipe after the limit is fine; any other failure is not.
        Some(status) if !status.success() && !cut => {
            let message = String::from_utf8_lossy(&stderr);
            let message = message.trim().trim_start_matches("fatal: ");
            return Err(AppError::Git(message.to_owned()));
        }
        Some(_) => {}
    }
    Ok((String::from_utf8_lossy(&stdout).into_owned(), cut))
}

/// Parses the output of `git log -L` run with the format and prefixes of `run_log`. `path` names
/// the file when a diff does not.
pub fn parse_log(output: &str, path: &str) -> LineHistory {
    let mut changes: Vec<LineChange> = Vec::new();
    // Line numbers of the next line of the current hunk, in the old and new file.
    let mut old_no = 0;
    let mut new_no = 0;
    // Between a commit's header (or a `diff --git` line) and its first hunk.
    let mut in_header = true;
    for line in output.split('\n') {
        let line = line.strip_suffix('\r').unwrap_or(line);
        if let Some(header) = line.strip_prefix(COMMIT_MARK) {
            if let Some(commit) = parse_header(header) {
                changes.push(LineChange {
                    commit,
                    diff: FileDiff {
                        path: path.to_owned(),
                        binary: false,
                        too_large: false,
                        truncated: false,
                        lfs: None,
                        images: None,
                        hunks: Vec::new(),
                    },
                });
            }
            in_header = true;
            continue;
        }
        let Some(change) = changes.last_mut() else {
            continue;
        };
        let diff = &mut change.diff;
        if let Some(hunk) = parse_hunk_header(line) {
            old_no = hunk.old_start;
            new_no = hunk.new_start;
            diff.hunks.push(hunk);
            in_header = false;
            continue;
        }
        if line.starts_with("diff --git ") {
            in_header = true;
            continue;
        }
        if in_header {
            if let Some(name) = line.strip_prefix("+++ b/") {
                diff.path = name.to_owned();
            } else if line.starts_with("Binary files ") {
                diff.binary = true;
            }
            continue;
        }
        let Some(hunk) = diff.hunks.last_mut() else {
            continue;
        };
        let (kind, text) = match line.chars().next() {
            Some('+') => (LineKind::Add, &line[1..]),
            Some('-') => (LineKind::Del, &line[1..]),
            Some(' ') => (LineKind::Context, &line[1..]),
            // "\ No newline at end of file", blank separators, anything else.
            _ => continue,
        };
        let (old, new) = match kind {
            LineKind::Add => (None, Some(new_no)),
            LineKind::Del => (Some(old_no), None),
            LineKind::Context => (Some(old_no), Some(new_no)),
        };
        if old.is_some() {
            old_no += 1;
        }
        if new.is_some() {
            new_no += 1;
        }
        hunk.lines.push(DiffLine {
            kind,
            old_no: old,
            new_no: new,
            text: text.to_owned(),
        });
    }
    LineHistory {
        changes,
        truncated: false,
    }
}

/// `<id>\0<author>\0<time>\0<summary>`.
fn parse_header(header: &str) -> Option<BlameCommit> {
    let mut fields = header.splitn(4, '\0');
    let id = fields.next()?.trim();
    if id.is_empty() {
        return None;
    }
    let author = fields.next().unwrap_or_default();
    let time = fields
        .next()
        .unwrap_or_default()
        .trim()
        .parse()
        .unwrap_or(0);
    let summary = fields.next().unwrap_or_default();
    Some(BlameCommit {
        id: id.to_owned(),
        summary: summary.to_owned(),
        author: author.to_owned(),
        time,
    })
}

/// `@@ -a,b +c,d @@`, where `,b` and `,d` may be missing (meaning 1).
fn parse_hunk_header(line: &str) -> Option<Hunk> {
    let rest = line.strip_prefix("@@ -")?;
    let (ranges, _) = rest.split_once(" @@")?;
    let (old, new) = ranges.split_once(" +")?;
    let range = |text: &str| -> Option<(u32, u32)> {
        match text.split_once(',') {
            Some((start, len)) => Some((start.parse().ok()?, len.parse().ok()?)),
            None => Some((text.parse().ok()?, 1)),
        }
    };
    let (old_start, old_lines) = range(old)?;
    let (new_start, new_lines) = range(new)?;
    Some(Hunk {
        old_start,
        old_lines,
        new_start,
        new_lines,
        lines: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const OUTPUT: &str = "\u{1}aaa\0Ada\01700000000\0second\n\
\n\
diff --git a/new.txt b/new.txt\n\
--- a/new.txt\n\
+++ b/new.txt\n\
@@ -2,2 +2,2 @@\n\
-b\n\
+B\n \
c\n\
\u{1}bbb\0Bob\01600000000\0first\n\
\n\
diff --git a/old.txt b/old.txt\n\
--- /dev/null\n\
+++ b/old.txt\n\
@@ -0,0 +2 @@\n\
+b\n\
\\ No newline at end of file\n";

    #[test]
    fn commits_and_their_hunks_are_parsed() {
        let history = parse_log(OUTPUT, "new.txt");
        assert_eq!(history.changes.len(), 2);

        let first = &history.changes[0];
        assert_eq!(first.commit.id, "aaa");
        assert_eq!(first.commit.author, "Ada");
        assert_eq!(first.commit.time, 1_700_000_000);
        assert_eq!(first.commit.summary, "second");
        assert_eq!(first.diff.path, "new.txt");
        let lines: Vec<_> = first.diff.hunks[0]
            .lines
            .iter()
            .map(|l| (l.kind, l.old_no, l.new_no, l.text.as_str()))
            .collect();
        assert_eq!(
            lines,
            [
                (LineKind::Del, Some(2), None, "b"),
                (LineKind::Add, None, Some(2), "B"),
                (LineKind::Context, Some(3), Some(3), "c"),
            ]
        );

        let second = &history.changes[1];
        assert_eq!(second.commit.summary, "first");
        assert_eq!(second.diff.path, "old.txt");
        let hunk = &second.diff.hunks[0];
        assert_eq!((hunk.new_start, hunk.new_lines), (2, 1));
        assert_eq!(hunk.lines.len(), 1);
        assert_eq!(hunk.lines[0].new_no, Some(2));
    }

    #[test]
    fn empty_output_has_no_changes() {
        assert!(parse_log("", "a.txt").changes.is_empty());
    }

    #[test]
    fn hunk_headers_without_lengths_mean_one_line() {
        let hunk = parse_hunk_header("@@ -3 +4,0 @@ fn main()").unwrap();
        assert_eq!(
            (
                hunk.old_start,
                hunk.old_lines,
                hunk.new_start,
                hunk.new_lines
            ),
            (3, 1, 4, 0)
        );
        assert!(parse_hunk_header("not a hunk").is_none());
    }
}
