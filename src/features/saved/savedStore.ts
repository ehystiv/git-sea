import { create } from "zustand";
import { persist } from "zustand/middleware";
import { removeSaved, toggleSaved, type SavedSearch, type SavedSearches } from "./saved";

interface SavedSearchesStore {
  all: SavedSearches;
  toggle: (repo: string, saved: SavedSearch) => void;
  remove: (repo: string, saved: SavedSearch) => void;
}

/** Saved searches and branch filters, remembered across launches. */
export const useSavedSearches = create<SavedSearchesStore>()(
  persist(
    (set) => ({
      all: {},
      toggle: (repo, saved) => set((s) => ({ all: toggleSaved(s.all, repo, saved) })),
      remove: (repo, saved) => set((s) => ({ all: removeSaved(s.all, repo, saved) })),
    }),
    { name: "git-sea:saved-searches" },
  ),
);
