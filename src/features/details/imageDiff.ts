import type { ImageData, ImageFormat, ImagePair } from "../../lib/bindings";
import { formatBytes, formatCount } from "../../lib/format";
import { t, type Messages } from "../../lib/i18n";

const FORMAT_NAMES: Record<ImageFormat, string> = { Png: "PNG", Jpeg: "JPEG", Gif: "GIF", Webp: "WebP", Svg: "SVG" };

/** Width and height of a loaded picture, in pixels. */
export interface Dimensions {
  width: number;
  height: number;
}

export interface ImageSide {
  key: "old" | "new";
  /** "Before" and "After" for a changed image; "Added" or "Deleted" when only one side is an image. */
  label: string;
  image: ImageData;
}

/** The sides of a change to show, old first. */
export function imageSides(pair: ImagePair, m: Messages = t()): ImageSide[] {
  const both = pair.old !== null && pair.new !== null;
  const sides: ImageSide[] = [];
  if (pair.old) sides.push({ key: "old", label: both ? m.image.before : m.image.deleted, image: pair.old });
  if (pair.new) sides.push({ key: "new", label: both ? m.image.after : m.image.added, image: pair.new });
  return sides;
}

/** "PNG · 12 kB · 640 × 480 px": what an image is, with its dimensions once it has loaded. */
export function imageCaption(image: ImageData, dimensions: Dimensions | null, m: Messages = t()): string {
  const parts = [FORMAT_NAMES[image.format], formatBytes(image.size ?? 0)];
  if (dimensions && dimensions.width > 0 && dimensions.height > 0) {
    parts.push(m.image.dimensions(formatCount(dimensions.width), formatCount(dimensions.height)));
  }
  return parts.join(" · ");
}

/** How the size changed between the two sides; null unless both are images. */
export function sizeChange(pair: ImagePair, m: Messages = t()): string | null {
  if (!pair.old || !pair.new) return null;
  const delta = (pair.new.size ?? 0) - (pair.old.size ?? 0);
  if (delta === 0) return m.image.sameSize;
  return delta > 0 ? m.image.larger(formatBytes(delta)) : m.image.smaller(formatBytes(-delta));
}
