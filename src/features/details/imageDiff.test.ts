import { describe, expect, it } from "vitest";
import type { ImageData } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { it as italian } from "../../lib/i18n/it";
import { imageCaption, imageSides, sizeChange } from "./imageDiff";

function image(size: number, format: ImageData["format"] = "Png"): ImageData {
  return { format, size, dataUrl: "data:image/png;base64," };
}

describe("imageSides", () => {
  it("labels the two sides of a changed image before and after", () => {
    const sides = imageSides({ old: image(10), new: image(20) }, en);
    expect(sides.map((s) => [s.key, s.label])).toEqual([["old", "Before"], ["new", "After"]]);
  });

  it("labels a single side as added or deleted", () => {
    expect(imageSides({ old: null, new: image(1) }, en).map((s) => s.label)).toEqual(["Added"]);
    expect(imageSides({ old: image(1), new: null }, italian).map((s) => s.label)).toEqual(["Eliminata"]);
  });
});

describe("imageCaption", () => {
  it("names the format and the size, then the dimensions once known", () => {
    expect(imageCaption(image(512, "Webp"), null, en)).toBe("WebP · 512 byte");
    expect(imageCaption(image(512, "Svg"), { width: 1280, height: 720 }, en)).toBe("SVG · 512 byte · 1,280 × 720 px");
  });

  it("leaves out dimensions a picture didn't report", () => {
    // An SVG without width and height loads with zero natural dimensions in some engines.
    expect(imageCaption(image(512, "Svg"), { width: 0, height: 0 }, en)).toBe("SVG · 512 byte");
  });
});

describe("sizeChange", () => {
  it("says how much bigger or smaller the new side is", () => {
    expect(sizeChange({ old: image(1000), new: image(3000) }, en)).toBe("2 kB larger");
    expect(sizeChange({ old: image(3000), new: image(1000) }, italian)).toBe("2 kB in meno");
    expect(sizeChange({ old: image(5), new: image(5) }, en)).toBe("Same size");
  });

  it("is null when only one side is an image", () => {
    expect(sizeChange({ old: null, new: image(5) }, en)).toBeNull();
  });
});
