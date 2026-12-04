import { describe, expect, it } from "vitest";
import { isLastStep, moveStep, shouldShowAtLaunch, STEPS } from "./steps";

describe("welcome tour", () => {
  it("moves between pages without leaving the tour", () => {
    expect(moveStep(0, 1)).toBe(1);
    expect(moveStep(0, -1)).toBe(0);
    expect(moveStep(STEPS.length - 1, 1)).toBe(STEPS.length - 1);
    expect(isLastStep(STEPS.length - 1)).toBe(true);
    expect(isLastStep(0)).toBe(false);
  });

  it("opens by itself only the first time git-sea starts", () => {
    expect(shouldShowAtLaunch(null, null)).toBe(true);
    expect(shouldShowAtLaunch({ seen: false }, null)).toBe(true);
    expect(shouldShowAtLaunch({ seen: true }, null)).toBe(false);
  });

  it("stays closed for people who used git-sea before the tour existed", () => {
    expect(shouldShowAtLaunch(null, '{"state":{"recents":[]}}')).toBe(false);
    expect(shouldShowAtLaunch({}, '{"state":{}}')).toBe(false);
    // Once the tour has saved its own state, that is what counts.
    expect(shouldShowAtLaunch({ seen: false }, '{"state":{}}')).toBe(true);
  });
});
