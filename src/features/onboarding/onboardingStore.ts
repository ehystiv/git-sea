import { create } from "zustand";
import { persist } from "zustand/middleware";
import { moveStep, shouldShowAtLaunch } from "./steps";

interface OnboardingStore {
  /** The tour was closed once, so it no longer opens at launch. */
  seen: boolean;
  open: boolean;
  step: number;
  /** Opens the tour on its first page. */
  start: () => void;
  move: (delta: number) => void;
  goTo: (step: number) => void;
  /** Closes the tour, skipped or finished, and remembers it was seen. */
  close: () => void;
}

const STORAGE_KEY = "git-sea:onboarding";
/** What the tabs store saved: there only if git-sea ran before. */
const EARLIER_USE_KEY = "git-sea:recents";

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Read once, before anything else writes to the storage at this launch. */
const earlierUse = readStorage(EARLIER_USE_KEY);

/** The welcome tour: opened by itself at the first launch, then from the palette or the settings. */
export const useOnboarding = create<OnboardingStore>()(
  persist(
    (set) => ({
      seen: false,
      open: false,
      step: 0,
      start: () => set({ open: true, step: 0 }),
      move: (delta) => set((s) => ({ step: moveStep(s.step, delta) })),
      goTo: (step) => set({ step: moveStep(step, 0) }),
      close: () => set({ open: false, seen: true }),
    }),
    {
      name: STORAGE_KEY,
      partialize: (s) => ({ seen: s.seen }),
      merge: (stored, current) => {
        const show = shouldShowAtLaunch(stored as { seen?: unknown } | null, earlierUse);
        return { ...current, seen: !show, open: show };
      },
    },
  ),
);

// Saves the state at once, so a first launch quit with the tour still open shows it again,
// instead of being taken for an earlier use (the tabs store has saved by then).
if (useOnboarding.getState().open) useOnboarding.setState({ seen: false });
