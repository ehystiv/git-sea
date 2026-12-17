import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { EditorChoice } from "../../lib/bindings";
import { DEFAULT_CHOICE, parseChoice } from "./editor";

interface EditorStore {
  /** The editor that opens files of the working copy. */
  choice: EditorChoice;
  setChoice: (choice: EditorChoice) => void;
}

export const useEditorChoice = create<EditorStore>()(
  persist(
    (set) => ({
      choice: DEFAULT_CHOICE,
      setChoice: (choice) => set({ choice }),
    }),
    {
      name: "git-sea:editor",
      // A choice saved by another version is checked, not trusted.
      merge: (saved, current) => ({ ...current, choice: parseChoice((saved as { choice?: unknown } | undefined)?.choice) }),
    },
  ),
);
