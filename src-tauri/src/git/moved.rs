//! Lines that a change moved instead of removing and adding them, like `git diff --color-moved`:
//! a block of removed lines that comes back, in the same order, among the added lines of the same
//! file or of another file of the change. Leading and trailing whitespace is ignored, so code that
//! moved into or out of a block still counts as moved.

use std::collections::HashMap;

use gix::object::tree::diff::ChangeDetached;
use serde::Serialize;
use specta::Type;

use crate::error::AppError;
use crate::git::diff::{
    Hunk, LineKind, MAX_STATS_FILES, base_tree, change_blobs, file_change, git, parse_id,
    sorted_changes,
};

/// A moved block has at least this many lines...
const MIN_BLOCK_LINES: usize = 3;
/// ...and at least this many letters and digits, so runs of braces or blank lines don't count
/// (git uses the same threshold).
const MIN_ALNUM: usize = 20;
/// Candidate blocks tried for each added line: keeps lines repeated everywhere cheap.
const MAX_CANDIDATES: usize = 64;
/// Line comparisons for a whole change before the search gives up on the rest.
const MAX_WORK: usize = 4_000_000;

/// A line that belongs to a moved block, with where the block went or came from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MovedLine {
    /// Line number of this line in its file: in the old file for removed lines, in the new file
    /// for added lines.
    pub no: u32,
    /// The file on the other side of the move (the same file for moves inside a file).
    pub other_path: String,
    /// Line number of the matching line on the other side.
    pub other_no: u32,
    /// The first line of its block.
    pub block_start: bool,
}

/// The moved lines of one file of a change.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FileMoves {
    pub path: String,
    /// Removed lines that were added again elsewhere.
    pub removed: Vec<MovedLine>,
    /// Added lines that were removed elsewhere.
    pub added: Vec<MovedLine>,
}

/// The removed and added lines of one file, with their line numbers, in order.
#[derive(Debug, Clone, Default)]
pub struct ChangedLines {
    pub path: String,
    pub removed: Vec<(u32, String)>,
    pub added: Vec<(u32, String)>,
}

impl ChangedLines {
    pub fn from_hunks(path: &str, hunks: &[Hunk]) -> Self {
        let mut out = ChangedLines {
            path: path.to_owned(),
            ..Default::default()
        };
        for line in hunks.iter().flat_map(|h| &h.lines) {
            match (line.kind, line.old_no, line.new_no) {
                (LineKind::Del, Some(no), _) => out.removed.push((no, line.text.clone())),
                (LineKind::Add, _, Some(no)) => out.added.push((no, line.text.clone())),
                _ => {}
            }
        }
        out
    }
}

fn alnum(text: &str) -> usize {
    text.chars().filter(|c| c.is_alphanumeric()).count()
}

/// Finds the moved blocks among the changed lines of the files of one change. Each removed line
/// belongs to at most one block; among the blocks that start at an added line, the longest wins.
pub fn find_moves(files: &[ChangedLines]) -> Vec<FileMoves> {
    let removed: Vec<Vec<(u32, &str)>> = files
        .iter()
        .map(|f| f.removed.iter().map(|(n, t)| (*n, t.trim())).collect())
        .collect();
    let mut index: HashMap<&str, Vec<(usize, usize)>> = HashMap::new();
    for (f, lines) in removed.iter().enumerate() {
        for (i, (_, key)) in lines.iter().enumerate() {
            if !key.is_empty() {
                index.entry(key).or_default().push((f, i));
            }
        }
    }
    let mut used: Vec<Vec<bool>> = removed.iter().map(|l| vec![false; l.len()]).collect();
    let mut moves: Vec<FileMoves> = files
        .iter()
        .map(|f| FileMoves {
            path: f.path.clone(),
            ..Default::default()
        })
        .collect();
    let mut work = 0usize;

    for (af, file) in files.iter().enumerate() {
        let added: Vec<(u32, &str)> = file.added.iter().map(|(n, t)| (*n, t.trim())).collect();
        let mut p = 0;
        while p < added.len() && work < MAX_WORK {
            let Some(candidates) = added.get(p).and_then(|(_, key)| index.get(key)) else {
                p += 1;
                continue;
            };
            // The longest run of equal lines, consecutive on both sides, from each candidate.
            let mut best: Option<(usize, usize, usize)> = None;
            for &(rf, ri) in candidates
                .iter()
                .filter(|&&(rf, ri)| !used[rf][ri])
                .take(MAX_CANDIDATES)
            {
                let lines = &removed[rf];
                let mut len = 1;
                while let (Some(a), Some(r)) = (added.get(p + len), lines.get(ri + len)) {
                    work += 1;
                    let (prev_a, prev_r) = (added[p + len - 1].0, lines[ri + len - 1].0);
                    if a.0 != prev_a + 1 || r.0 != prev_r + 1 || a.1 != r.1 || used[rf][ri + len] {
                        break;
                    }
                    len += 1;
                }
                if best.is_none_or(|(_, _, l)| len > l) {
                    best = Some((rf, ri, len));
                }
            }
            let Some((rf, ri, len)) = best else {
                p += 1;
                continue;
            };
            let letters: usize = added[p..p + len].iter().map(|(_, t)| alnum(t)).sum();
            if len < MIN_BLOCK_LINES || letters < MIN_ALNUM {
                p += 1;
                continue;
            }
            for k in 0..len {
                used[rf][ri + k] = true;
                let (old_no, new_no) = (removed[rf][ri + k].0, added[p + k].0);
                moves[rf].removed.push(MovedLine {
                    no: old_no,
                    other_path: files[af].path.clone(),
                    other_no: new_no,
                    block_start: k == 0,
                });
                moves[af].added.push(MovedLine {
                    no: new_no,
                    other_path: files[rf].path.clone(),
                    other_no: old_no,
                    block_start: k == 0,
                });
            }
            p += len;
        }
    }

    for m in &mut moves {
        m.removed.sort_by_key(|l| l.no);
    }
    moves
        .into_iter()
        .filter(|m| !m.removed.is_empty() || !m.added.is_empty())
        .collect()
}

/// The moved lines of a commit compared with its first parent, or with `base` when given. Looks at
/// the same files as the line statistics of `commit_details`, skipping binary and huge ones.
pub fn commit_moves(
    repo: &gix::Repository,
    commit_id: &str,
    base: Option<&str>,
) -> Result<Vec<FileMoves>, AppError> {
    let commit = repo.find_commit(parse_id(commit_id)?).map_err(git)?;
    let new_tree = commit.tree().map_err(git)?;
    let parent = base_tree(repo, &commit, base)?;
    let changes: Vec<ChangeDetached> = repo
        .diff_tree_to_tree(parent.as_ref().map(|(_, tree)| tree), Some(&new_tree), None)
        .map_err(git)?;

    let mut files = Vec::new();
    for change in sorted_changes(&changes).into_iter().take(MAX_STATS_FILES) {
        let Some(file) = file_change(change) else {
            continue;
        };
        if file.binary {
            continue;
        }
        let Some((old, new)) = change_blobs(repo, change) else {
            continue;
        };
        let diff = crate::git::diff::content_diff(&file.path, &old, &new);
        if !diff.hunks.is_empty() {
            files.push(ChangedLines::from_hunks(&file.path, &diff.hunks));
        }
    }
    Ok(find_moves(&files))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::diff::build_hunks;

    /// Moved lines between two contents of one file.
    fn moves_in_text(path: &str, old: &str, new: &str) -> FileMoves {
        let (hunks, _) = build_hunks(old, new);
        find_moves(&[ChangedLines::from_hunks(path, &hunks)])
            .into_iter()
            .next()
            .unwrap_or_else(|| FileMoves {
                path: path.to_owned(),
                ..Default::default()
            })
    }

    fn file(path: &str, removed: &[(u32, &str)], added: &[(u32, &str)]) -> ChangedLines {
        let own = |l: &[(u32, &str)]| l.iter().map(|(n, t)| (*n, (*t).to_owned())).collect();
        ChangedLines {
            path: path.to_owned(),
            removed: own(removed),
            added: own(added),
        }
    }

    const BLOCK: [&str; 3] = ["fn helper() {", "    compute_everything(input);", "}"];

    #[test]
    fn a_block_moved_inside_a_file_is_found() {
        let old = format!("{}\na\nb\nc\nd\n", BLOCK.join("\n"));
        let new = format!("a\nb\nc\nd\n{}\n", BLOCK.join("\n"));
        let moves = moves_in_text("lib.rs", &old, &new);
        assert_eq!(
            moves.removed.iter().map(|l| l.no).collect::<Vec<_>>(),
            [1, 2, 3]
        );
        assert_eq!(
            moves.added.iter().map(|l| l.no).collect::<Vec<_>>(),
            [5, 6, 7]
        );
        assert!(moves.added[0].block_start && !moves.added[1].block_start);
        assert_eq!(
            (
                moves.removed[0].other_path.as_str(),
                moves.removed[0].other_no
            ),
            ("lib.rs", 5)
        );
    }

    #[test]
    fn a_block_moved_to_another_file_with_new_indentation_is_found() {
        let removed: Vec<(u32, &str)> = BLOCK
            .iter()
            .enumerate()
            .map(|(i, t)| (10 + i as u32, *t))
            .collect();
        let added: Vec<(u32, &str)> = BLOCK
            .iter()
            .enumerate()
            .map(|(i, t)| (2 + i as u32, *t))
            .collect();
        let indented: Vec<String> = added.iter().map(|(_, t)| format!("    {t}")).collect();
        let added: Vec<(u32, &str)> = added
            .iter()
            .zip(&indented)
            .map(|((n, _), t)| (*n, t.as_str()))
            .collect();
        let moves = find_moves(&[file("a.rs", &removed, &[]), file("b.rs", &[], &added)]);
        assert_eq!(moves.len(), 2);
        assert_eq!(moves[0].path, "a.rs");
        assert_eq!(moves[0].removed[0].other_path, "b.rs");
        assert_eq!(moves[0].removed[0].other_no, 2);
        assert_eq!(moves[1].added[2].other_no, 12);
    }

    #[test]
    fn short_or_trivial_runs_are_not_moves() {
        // Two lines only.
        let two = find_moves(&[file(
            "a.rs",
            &[(1, "let first_value = 1;"), (2, "let second_value = 2;")],
            &[(8, "let first_value = 1;"), (9, "let second_value = 2;")],
        )]);
        assert!(two.is_empty());
        // Three lines, but only braces.
        let braces = find_moves(&[file(
            "a.rs",
            &[(1, "}"), (2, "}"), (3, "}")],
            &[(8, "}"), (9, "}"), (10, "}")],
        )]);
        assert!(braces.is_empty());
    }

    #[test]
    fn a_block_must_be_consecutive_on_both_sides() {
        let moves = find_moves(&[file(
            "a.rs",
            &[(1, BLOCK[0]), (2, BLOCK[1]), (5, BLOCK[2])],
            &[(8, BLOCK[0]), (9, BLOCK[1]), (10, BLOCK[2])],
        )]);
        assert!(moves.is_empty());
    }

    #[test]
    fn each_removed_line_is_used_once() {
        let removed: Vec<(u32, &str)> = BLOCK
            .iter()
            .enumerate()
            .map(|(i, t)| (1 + i as u32, *t))
            .collect();
        let first: Vec<(u32, &str)> = BLOCK
            .iter()
            .enumerate()
            .map(|(i, t)| (10 + i as u32, *t))
            .collect();
        let second: Vec<(u32, &str)> = BLOCK
            .iter()
            .enumerate()
            .map(|(i, t)| (20 + i as u32, *t))
            .collect();
        let added: Vec<(u32, &str)> = first.into_iter().chain(second).collect();
        let moves = find_moves(&[file("a.rs", &removed, &added)]);
        assert_eq!(moves[0].removed.len(), 3);
        assert_eq!(
            moves[0].added.iter().map(|l| l.no).collect::<Vec<_>>(),
            [10, 11, 12]
        );
    }

    #[test]
    fn the_longest_candidate_block_wins() {
        let moves = find_moves(&[file(
            "a.rs",
            &[
                (1, BLOCK[0]),
                (2, BLOCK[1]),
                (3, "other"),
                (7, BLOCK[0]),
                (8, BLOCK[1]),
                (9, BLOCK[2]),
            ],
            &[(20, BLOCK[0]), (21, BLOCK[1]), (22, BLOCK[2])],
        )]);
        assert_eq!(
            moves[0].removed.iter().map(|l| l.no).collect::<Vec<_>>(),
            [7, 8, 9]
        );
    }
}
