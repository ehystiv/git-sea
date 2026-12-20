//! Images in the history: PNG, JPEG, GIF, WebP and SVG files are shown as pictures in the file
//! browser and in the diff, instead of "binary file". The picture travels to the frontend as a
//! `data:` URL, which the content security policy allows for images; an SVG shown through `<img>`
//! runs no scripts.

use base64::Engine;
use serde::Serialize;
use specta::Type;

/// Images bigger than this are not sent to the frontend: the view says how big they are instead.
pub const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ImageFormat {
    Png,
    Jpeg,
    Gif,
    Webp,
    Svg,
}

impl ImageFormat {
    pub fn mime(self) -> &'static str {
        match self {
            ImageFormat::Png => "image/png",
            ImageFormat::Jpeg => "image/jpeg",
            ImageFormat::Gif => "image/gif",
            ImageFormat::Webp => "image/webp",
            ImageFormat::Svg => "image/svg+xml",
        }
    }
}

/// One side of an image: its format and size, and the picture itself unless it is too big.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImageData {
    pub format: ImageFormat,
    #[specta(type = f64)]
    pub size: u64,
    /// `data:<mime>;base64,...`; `None` when the image is bigger than [`MAX_IMAGE_BYTES`].
    pub data_url: Option<String>,
}

/// The two sides of a changed image; a side is `None` when the file is missing there or is not an
/// image (an LFS pointer, a file that changed format into something else).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImagePair {
    pub old: Option<ImageData>,
    pub new: Option<ImageData>,
}

/// The image format of `data`: raster formats by their magic bytes, whatever the file's name;
/// SVG, being text, only for a `.svg` path whose start mentions `<svg`.
pub fn sniff(path: &str, data: &[u8]) -> Option<ImageFormat> {
    if data.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some(ImageFormat::Png);
    }
    if data.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some(ImageFormat::Jpeg);
    }
    if data.starts_with(b"GIF87a") || data.starts_with(b"GIF89a") {
        return Some(ImageFormat::Gif);
    }
    if data.len() >= 12 && &data[..4] == b"RIFF" && &data[8..12] == b"WEBP" {
        return Some(ImageFormat::Webp);
    }
    let svg_path = std::path::Path::new(path)
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("svg"));
    let head = &data[..data.len().min(4096)];
    if svg_path && head.windows(4).any(|w| w.eq_ignore_ascii_case(b"<svg")) {
        return Some(ImageFormat::Svg);
    }
    None
}

/// `data` as an image, or `None` when it is not one.
pub fn image_data(path: &str, data: &[u8]) -> Option<ImageData> {
    let format = sniff(path, data)?;
    let data_url = (data.len() <= MAX_IMAGE_BYTES).then(|| {
        format!(
            "data:{};base64,{}",
            format.mime(),
            base64::engine::general_purpose::STANDARD.encode(data)
        )
    });
    Some(ImageData {
        format,
        size: data.len() as u64,
        data_url,
    })
}

/// Both sides of a change as images, or `None` when neither side is one. `old_path` is where the
/// old side was, for renames.
pub fn image_pair(path: &str, old_path: &str, old: &[u8], new: &[u8]) -> Option<ImagePair> {
    let pair = ImagePair {
        old: image_data(old_path, old),
        new: image_data(path, new),
    };
    (pair.old.is_some() || pair.new.is_some()).then_some(pair)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognises_raster_formats_by_their_bytes() {
        assert_eq!(
            sniff("a.bin", b"\x89PNG\r\n\x1a\nrest"),
            Some(ImageFormat::Png)
        );
        assert_eq!(
            sniff("a", &[0xFF, 0xD8, 0xFF, 0xE0]),
            Some(ImageFormat::Jpeg)
        );
        assert_eq!(sniff("a.gif", b"GIF89a...."), Some(ImageFormat::Gif));
        assert_eq!(
            sniff("a.webp", b"RIFF\0\0\0\0WEBPVP8 "),
            Some(ImageFormat::Webp)
        );
        assert_eq!(sniff("a.png", b"not a picture"), None);
        assert_eq!(sniff("a.png", b""), None);
    }

    #[test]
    fn recognises_svg_by_name_and_content() {
        let svg = b"<?xml version=\"1.0\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\"/>";
        assert_eq!(sniff("icons/logo.SVG", svg), Some(ImageFormat::Svg));
        assert_eq!(sniff("logo.txt", svg), None);
        assert_eq!(sniff("svg", svg), None);
        assert_eq!(sniff("logo.svg", b"<html></html>"), None);
    }

    #[test]
    fn encodes_small_images_as_data_urls_only() {
        let png = b"\x89PNG\r\n\x1a\n";
        let image = image_data("a.png", png).expect("a PNG");
        assert_eq!(image.size, 8);
        assert_eq!(
            image.data_url.as_deref(),
            Some("data:image/png;base64,iVBORw0KGgo=")
        );

        let mut big = png.to_vec();
        big.resize(MAX_IMAGE_BYTES + 1, 0);
        let image = image_data("a.png", &big).expect("a PNG");
        assert_eq!(image.data_url, None);
        assert_eq!(image.size, (MAX_IMAGE_BYTES + 1) as u64);
    }

    #[test]
    fn pairs_need_an_image_on_one_side() {
        let png = b"\x89PNG\r\n\x1a\n";
        let added = image_pair("a.png", "a.png", b"", png).expect("a pair");
        assert!(added.old.is_none() && added.new.is_some());
        assert!(image_pair("a.txt", "a.txt", b"x", b"y").is_none());
    }
}
