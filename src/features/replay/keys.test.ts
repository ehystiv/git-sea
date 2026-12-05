import { describe, expect, it } from "vitest";
import { replayKeyAction, type KeyContext } from "./keys";

const base: KeyContext = { active: true, busy: false, typing: false, onButton: false, inOtherDialog: false };

describe("replayKeyAction", () => {
  it("plays or pauses with Space and closes with Escape", () => {
    expect(replayKeyAction(" ", base)).toBe("toggle");
    expect(replayKeyAction("Escape", base)).toBe("close");
    expect(replayKeyAction("a", base)).toBeNull();
  });

  it("stops a running export with Escape, and ignores Space meanwhile", () => {
    expect(replayKeyAction("Escape", { ...base, busy: true })).toBe("cancel");
    expect(replayKeyAction(" ", { ...base, busy: true })).toBeNull();
  });

  it("leaves Space to a focused button", () => {
    expect(replayKeyAction(" ", { ...base, onButton: true })).toBeNull();
  });

  it("does nothing in another tab or in another dialog", () => {
    for (const context of [{ ...base, active: false }, { ...base, inOtherDialog: true }]) {
      expect(replayKeyAction(" ", context)).toBeNull();
      expect(replayKeyAction("Escape", context)).toBeNull();
    }
  });

  it("leaves Space to a text field, but still closes with Escape", () => {
    expect(replayKeyAction(" ", { ...base, typing: true })).toBeNull();
    expect(replayKeyAction("Escape", { ...base, typing: true })).toBe("close");
  });
});
