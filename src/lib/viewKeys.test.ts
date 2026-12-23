import { describe, expect, it } from "vitest";
import { isViewKey } from "./viewKeys";

const page = (dialog: boolean) => ({ querySelector: () => (dialog ? {} : null) }) as unknown as Document;
const element = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as EventTarget;

describe("isViewKey", () => {
  it("leaves the keys typed in a field to the field", () => {
    for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) expect(isViewKey(element(tag), page(false))).toBe(false);
    expect(isViewKey(element("DIV", true), page(false))).toBe(false);
    expect(isViewKey(element("BUTTON"), page(false))).toBe(true);
    expect(isViewKey(null, page(false))).toBe(true);
  });

  it("gives the views no key while a dialog is open, wherever the focus is", () => {
    expect(isViewKey(element("BODY"), page(true))).toBe(false);
    expect(isViewKey(element("BUTTON"), page(true))).toBe(false);
  });
});
