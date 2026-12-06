//! Git LFS pointer files: the small text files that stand in the repository for content kept on
//! an LFS server (<https://github.com/git-lfs/git-lfs/blob/main/docs/spec.md>). The history holds
//! only the pointer, so the file browser and the diff show the size it records instead of its text.

/// Pointers are smaller than this, by the specification.
const MAX_POINTER_BYTES: usize = 1024;

/// The first line of a pointer; the second form comes from the first releases of Git LFS.
const VERSIONS: [&str; 2] = [
    "version https://git-lfs.github.com/spec/v1",
    "version https://hawser.github.com/spec/v1",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LfsPointer {
    /// The SHA-256 of the real content, in hex.
    pub oid: String,
    /// The size of the real content, in bytes.
    pub size: u64,
}

/// The pointer `data` holds, or `None` when it is not an LFS pointer.
pub fn parse_pointer(data: &[u8]) -> Option<LfsPointer> {
    if data.len() >= MAX_POINTER_BYTES {
        return None;
    }
    let text = std::str::from_utf8(data).ok()?;
    let mut lines = text.lines();
    if !VERSIONS.contains(&lines.next()?) {
        return None;
    }
    let (mut oid, mut size) = (None, None);
    for line in lines {
        let (key, value) = line.split_once(' ')?;
        match key {
            "oid" => {
                let hex = value.strip_prefix("sha256:")?;
                if hex.len() != 64 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                    return None;
                }
                oid = Some(hex.to_owned());
            }
            "size" => size = Some(value.parse().ok()?),
            // Other keys (such as `ext-…`) are allowed and say nothing about the content.
            _ => {}
        }
    }
    Some(LfsPointer {
        oid: oid?,
        size: size?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const OID: &str = "4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393";

    fn pointer(version: &str, size: &str) -> String {
        format!("{version}\noid sha256:{OID}\nsize {size}\n")
    }

    #[test]
    fn reads_the_size_and_the_oid() {
        let data = pointer(VERSIONS[0], "12345");
        assert_eq!(
            parse_pointer(data.as_bytes()),
            Some(LfsPointer {
                oid: OID.to_owned(),
                size: 12345
            })
        );
    }

    #[test]
    fn accepts_the_old_version_line_crlf_and_extensions() {
        let data = format!("{}\r\noid sha256:{OID}\r\nsize 7\r\n", VERSIONS[1]);
        assert_eq!(parse_pointer(data.as_bytes()).map(|p| p.size), Some(7));
        let data = format!(
            "{}\next-0-foo sha256:{OID}\noid sha256:{OID}\nsize 3\n",
            VERSIONS[0]
        );
        assert_eq!(parse_pointer(data.as_bytes()).map(|p| p.size), Some(3));
    }

    #[test]
    fn rejects_anything_else() {
        assert_eq!(parse_pointer(b""), None);
        assert_eq!(parse_pointer(b"hello\nworld\n"), None);
        assert_eq!(parse_pointer(pointer(VERSIONS[0], "big").as_bytes()), None);
        assert_eq!(parse_pointer(pointer("version 2", "1").as_bytes()), None);
        let no_size = format!("{}\noid sha256:{OID}\n", VERSIONS[0]);
        assert_eq!(parse_pointer(no_size.as_bytes()), None);
        let short_oid = format!("{}\noid sha256:abc\nsize 1\n", VERSIONS[0]);
        assert_eq!(parse_pointer(short_oid.as_bytes()), None);
        let mut long = pointer(VERSIONS[0], "1");
        long.push_str(&"x".repeat(MAX_POINTER_BYTES));
        assert_eq!(parse_pointer(long.as_bytes()), None);
    }
}
