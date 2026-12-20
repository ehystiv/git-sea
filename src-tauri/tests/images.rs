use std::path::{Path, PathBuf};
use std::process::Command;

use git_sea_lib::git::diff::file_diff;
use git_sea_lib::git::image::ImageFormat;
use git_sea_lib::git::tree::file_content;
use git_sea_lib::git::worktree::worktree_diff;

fn fixture(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("git-sea-test-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/images.sh");
    let status = Command::new("sh")
        .arg(script)
        .arg(&dir)
        .status()
        .expect("failed to run fixture script");
    assert!(status.success(), "images.sh failed");
    dir
}

fn head(repo: &gix::Repository) -> String {
    repo.rev_parse_single("HEAD").unwrap().to_string()
}

#[test]
fn a_changed_png_has_both_sides_as_pictures() {
    let dir = fixture("images-png");
    let repo = gix::open(&dir).unwrap();
    let diff = file_diff(&repo, &head(&repo), "logo.png", None, None).unwrap();
    assert!(diff.binary);
    let images = diff.images.expect("images");
    let (old, new) = (images.old.unwrap(), images.new.unwrap());
    assert_eq!((old.format, old.size), (ImageFormat::Png, 16));
    assert_eq!((new.format, new.size), (ImageFormat::Png, 18));
    assert!(new.data_url.unwrap().starts_with("data:image/png;base64,"));
}

#[test]
fn an_svg_has_pictures_and_a_text_diff() {
    let dir = fixture("images-svg");
    let repo = gix::open(&dir).unwrap();
    let diff = file_diff(&repo, &head(&repo), "icon.svg", None, None).unwrap();
    assert!(!diff.binary);
    assert!(!diff.hunks.is_empty());
    let images = diff.images.expect("images");
    assert_eq!(images.old.unwrap().format, ImageFormat::Svg);
    assert_eq!(images.new.unwrap().format, ImageFormat::Svg);
}

#[test]
fn a_text_file_turned_into_an_image_has_only_the_new_side() {
    let dir = fixture("images-rename");
    let repo = gix::open(&dir).unwrap();
    let diff = file_diff(&repo, &head(&repo), "photo.jpg", Some("notes.txt"), None).unwrap();
    let images = diff.images.expect("images");
    assert!(images.old.is_none());
    assert_eq!(images.new.unwrap().format, ImageFormat::Jpeg);

    let text = file_diff(&repo, &head(&repo), "notes.txt", None, None).unwrap();
    assert!(text.images.is_none());
}

#[test]
fn the_file_browser_shows_images_and_keeps_svg_lines() {
    let dir = fixture("images-tree");
    let repo = gix::open(&dir).unwrap();
    let png = file_content(&repo, &head(&repo), "logo.png").unwrap();
    assert_eq!(png.image.unwrap().format, ImageFormat::Png);
    let svg = file_content(&repo, &head(&repo), "icon.svg").unwrap();
    assert_eq!(svg.image.unwrap().format, ImageFormat::Svg);
    assert_eq!(svg.lines.len(), 3);
    let jpeg = file_content(&repo, &head(&repo), "photo.jpg").unwrap();
    assert_eq!(jpeg.image.unwrap().format, ImageFormat::Jpeg);
}

#[test]
fn an_image_changed_in_the_working_copy_has_both_sides() {
    let dir = fixture("images-worktree");
    let repo = gix::open(&dir).unwrap();
    let diff = worktree_diff(&repo, "logo.png", None, false).unwrap();
    let images = diff.images.expect("images");
    assert_eq!(images.old.unwrap().size, 18);
    assert_eq!(images.new.unwrap().size, 19);
}
