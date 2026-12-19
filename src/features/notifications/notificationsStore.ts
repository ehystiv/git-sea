import { create } from "zustand";
import { persist } from "zustand/middleware";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import type { Notice } from "./notices";

interface NotificationsStore {
  /** System notifications for new commits on followed branches and failed CI. Off by default. */
  enabled: boolean;
  /** The system refused them when they were turned on. */
  denied: boolean;
  setEnabled: (on: boolean) => Promise<void>;
}

const inTauri = () => "__TAURI_INTERNALS__" in window;

export const useNotifications = create<NotificationsStore>()(
  persist(
    (set) => ({
      enabled: false,
      denied: false,
      setEnabled: async (on) => {
        if (!on) {
          set({ enabled: false, denied: false });
          return;
        }
        // Asking when they are turned on, not at the first notice, which may come hours later.
        const granted = inTauri() ? await allowed() : true;
        set({ enabled: granted, denied: !granted });
      },
    }),
    { name: "git-sea:notifications", partialize: (s) => ({ enabled: s.enabled }) },
  ),
);

async function allowed(): Promise<boolean> {
  try {
    if (await isPermissionGranted()) return true;
    return (await requestPermission()) === "granted";
  } catch {
    return false;
  }
}

/** Shows `notice` as a system notification, when they are on and the app is not in front. */
export function notify(notice: Notice | null): void {
  if (!notice || !useNotifications.getState().enabled || !inTauri()) return;
  // In front, the graph and the CI panel already show it.
  if (document.hasFocus()) return;
  try {
    sendNotification(notice);
  } catch {
    // A notification that cannot be shown is not worth an error.
  }
}
