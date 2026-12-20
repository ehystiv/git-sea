import { useState } from "react";
import type { ImageData, ImagePair } from "../../lib/bindings";
import { formatBytes } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { imageCaption, imageSides, sizeChange, type Dimensions } from "./imageDiff";
import styles from "./ImageView.module.css";

/** One picture on a checkerboard, with its format, size and dimensions under it. */
function Picture({ image, path, label, side }: { image: ImageData; path: string; label?: string; side?: "old" | "new" }) {
  const m = useT();
  const [dimensions, setDimensions] = useState<Dimensions | null>(null);
  return (
    <figure className={`${styles.side} ${side ? styles[side] : ""}`}>
      {label && <span className={styles.label}>{label}</span>}
      <div className={styles.frame}>
        {image.dataUrl ? (
          <img
            src={image.dataUrl}
            alt={m.image.alt(path)}
            draggable={false}
            onLoad={(e) => setDimensions({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
          />
        ) : (
          <span className={styles.tooLarge}>{m.image.tooLarge(formatBytes(image.size ?? 0))}</span>
        )}
      </div>
      <figcaption className={styles.caption}>{imageCaption(image, dimensions, m)}</figcaption>
    </figure>
  );
}

/** The two sides of a changed image, side by side (one side when it was added or deleted). */
export function ImageDiff({ images, path }: { images: ImagePair; path: string }) {
  const m = useT();
  const change = sizeChange(images, m);
  return (
    <>
      <div className={styles.images}>
        {imageSides(images, m).map((side) => (
          <Picture key={`${path}:${side.key}:${side.image.size}`} image={side.image} path={path} label={side.label} side={side.key} />
        ))}
      </div>
      {change && <p className={styles.change}>{change}</p>}
    </>
  );
}

/** An image as it is in a commit, for the file browser. */
export function ImagePreview({ image, path }: { image: ImageData; path: string }) {
  return (
    <div className={styles.images}>
      <Picture key={`${path}:${image.size}`} image={image} path={path} />
    </div>
  );
}
