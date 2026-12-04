/** The pages of the welcome tour, in order. */
export const STEPS = ["welcome", "open", "views", "details", "palette"] as const;
export type StepId = (typeof STEPS)[number];

/** The page `delta` pages away from `step`, kept inside the tour. */
export function moveStep(step: number, delta: number): number {
  return Math.min(STEPS.length - 1, Math.max(0, step + delta));
}

export const isLastStep = (step: number): boolean => step >= STEPS.length - 1;

/**
 * Whether the tour opens by itself at launch. It does once, the first time git-sea starts:
 * `stored` is what the tour saved (nothing before it ever ran), and `earlierUse` the tabs and
 * recents an earlier version saved, so people who used git-sea before the tour existed don't
 * get it on their next update.
 */
export function shouldShowAtLaunch(stored: { seen?: unknown } | null | undefined, earlierUse: string | null): boolean {
  if (stored && typeof stored.seen === "boolean") return !stored.seen;
  return earlierUse === null;
}
