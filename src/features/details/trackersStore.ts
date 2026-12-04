import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Tracker } from "./messageLinks";

interface TrackersStore {
  /** By repository path (normalized). */
  all: Record<string, Tracker>;
  /** Sets the tracker of a repository; an empty address removes it. */
  set: (repo: string, tracker: Tracker) => void;
}

/** Issue trackers for keys like `ABC-123`, per repository, remembered across launches. */
export const useTrackers = create<TrackersStore>()(
  persist(
    (set) => ({
      all: {},
      set: (repo, tracker) =>
        set((s) => {
          const all = { ...s.all };
          if (tracker.url.trim()) all[repo] = tracker;
          else delete all[repo];
          return { all };
        }),
    }),
    { name: "git-sea:trackers" },
  ),
);
