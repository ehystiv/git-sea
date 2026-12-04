import { create } from "zustand";
import { persist } from "zustand/middleware";
import { commands } from "./bindings";

interface AutoFetchStore {
  /** `git fetch` runs by itself when a repository opens and every few minutes. On by default. */
  autoFetch: boolean;
  setAutoFetch: (on: boolean) => void;
}

export const useAutoFetch = create<AutoFetchStore>()(
  persist(
    (set) => ({
      autoFetch: true,
      setAutoFetch: (autoFetch) => {
        set({ autoFetch });
        if ("__TAURI_INTERNALS__" in window) void commands.setAutoFetch(autoFetch).catch(() => undefined);
      },
    }),
    { name: "git-sea:auto-fetch" },
  ),
);

/** The setting as it is now, for `open_repo`, which applies it before the first fetch. */
export function autoFetchEnabled(): boolean {
  return useAutoFetch.getState().autoFetch;
}
