//! Shallow clones (`git clone --depth N`): the oldest commits they have name parents that were
//! never downloaded. Git takes those commits, listed in `.git/shallow`, as having no parents;
//! gix does so only in some of its walks. Here the boundary commits are replaced in memory by
//! copies without parents, so everything that reads them sees the history end there, as git does.

use gix::objs::Write;

/// A thread-local handle on `repo` whose history ends at the boundary of a shallow clone.
/// Nothing is written to disk.
pub fn open(repo: &gix::ThreadSafeRepository) -> gix::Repository {
    let mut repo = repo.to_thread_local();
    let boundary = boundary(&repo);
    if boundary.is_empty() {
        return repo;
    }
    let mut grafts = Vec::with_capacity(boundary.len());
    for id in boundary {
        // A commit that cannot be read is left to whoever asks for it.
        if let Ok(commit) = repo.find_commit(id) {
            grafts.push((id, without_parents(&commit.data)));
        }
    }
    repo.objects.enable_object_memory();
    for (id, data) in grafts {
        if let Err(err) = repo
            .objects
            .write_buf_with_known_id(gix::objs::Kind::Commit, &data, id)
        {
            tracing::warn!(%err, %id, "could not cut the history of a shallow clone");
        }
    }
    ignore_commit_graph(&mut repo);
    repo
}

/// A commit-graph file would still name the missing parents; git ignores it too in shallow clones.
fn ignore_commit_graph(repo: &mut gix::Repository) {
    let mut config = repo.config_snapshot_mut();
    if config.set_raw_value("core.commitGraph", "false").is_err() || config.commit().is_err() {
        tracing::warn!("could not turn off the commit-graph of a shallow clone");
    }
}

/// The commits whose parents a shallow clone does not have, in a fixed order; none for a full one.
pub fn boundary(repo: &gix::Repository) -> Vec<gix::ObjectId> {
    match repo.shallow_commits() {
        Ok(Some(commits)) => commits.iter().copied().collect(),
        Ok(None) => Vec::new(),
        Err(err) => {
            tracing::warn!(%err, "could not read the boundary of a shallow clone");
            Vec::new()
        }
    }
}

/// A raw commit object without its `parent` headers.
fn without_parents(commit: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(commit.len());
    let mut in_headers = true;
    for line in commit.split_inclusive(|&b| b == b'\n') {
        in_headers = in_headers && line != b"\n";
        if !(in_headers && line.starts_with(b"parent ")) {
            out.extend_from_slice(line);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_parent_headers_go() {
        let commit = b"tree a\nparent b\nparent c\nauthor A\n\nMerge\n\nparent of all fixes\n";
        assert_eq!(
            without_parents(commit),
            b"tree a\nauthor A\n\nMerge\n\nparent of all fixes\n"
        );
    }
}
