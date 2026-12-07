//! Git notes (`git notes`): text attached to a commit after it was made, kept in a separate ref
//! (`refs/notes/commits`, or `core.notesRef` when set). The notes ref points to a commit whose
//! tree names each annotated object by its hex id, either whole (`<40 hex>`) or split into
//! fan-out directories (`ab/cdef…`, `ab/cd/ef…`) once there are many notes.

use crate::error::AppError;
use crate::git::diff::git;

/// The ref git reads notes from when `core.notesRef` is not set.
pub const DEFAULT_NOTES_REF: &str = "refs/notes/commits";
/// Notes bigger than this are cut; a note is meant to be a few lines.
const MAX_NOTE_BYTES: usize = 64 * 1024;

fn notes_ref(repo: &gix::Repository) -> String {
    repo.config_snapshot()
        .string("core.notesRef")
        .map(|name| name.to_string())
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_NOTES_REF.to_owned())
}

/// The note attached to `id`, trimmed; `None` when there is no notes ref, no note for this
/// commit, or only an empty one.
pub fn note(repo: &gix::Repository, id: gix::ObjectId) -> Result<Option<String>, AppError> {
    let Some(mut reference) = repo
        .try_find_reference(notes_ref(repo).as_str())
        .map_err(git)?
    else {
        return Ok(None);
    };
    let tree = reference
        .peel_to_commit()
        .map_err(git)?
        .tree()
        .map_err(git)?;
    let Some(blob) = find_note(&tree, &id.to_string())? else {
        return Ok(None);
    };
    let data = repo.find_object(blob).map_err(git)?.detach().data;
    let text = String::from_utf8_lossy(&data[..data.len().min(MAX_NOTE_BYTES)]);
    let text = text.trim();
    Ok((!text.is_empty()).then(|| text.to_owned()))
}

/// The blob that holds the note for the object whose hex id is `hex`, looked up whole first and
/// then through a two-character fan-out directory, like git does.
fn find_note(tree: &gix::Tree<'_>, hex: &str) -> Result<Option<gix::ObjectId>, AppError> {
    if let Some(entry) = tree.find_entry(hex)
        && entry.mode().is_blob()
    {
        return Ok(Some(entry.object_id()));
    }
    if hex.len() <= 2 {
        return Ok(None);
    }
    let (dir, rest) = hex.split_at(2);
    let Some(entry) = tree.find_entry(dir).filter(|e| e.mode().is_tree()) else {
        return Ok(None);
    };
    let subtree = entry.object().map_err(git)?.into_tree();
    find_note(&subtree, rest)
}
