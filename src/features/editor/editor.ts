import type { Editor, EditorChoice, Hunk } from "../../lib/bindings";
import { t, type Messages } from "../../lib/i18n";

/** The editors in the order the settings list them. */
export const EDITORS: readonly Editor[] = ["VsCode", "Cursor", "Zed", "Sublime", "VsCodium"];

/** Product names: they are the same in every language. */
const EDITOR_NAMES: Record<Editor, string> = {
  VsCode: "Visual Studio Code",
  VsCodium: "VSCodium",
  Cursor: "Cursor",
  Zed: "Zed",
  Sublime: "Sublime Text",
};

export function editorName(editor: Editor): string {
  return EDITOR_NAMES[editor];
}

/** The choice the settings start with. */
export const DEFAULT_CHOICE: EditorChoice = { kind: "Auto" };

/** A saved choice, or the default when it is not one this version knows. */
export function parseChoice(value: unknown): EditorChoice {
  if (typeof value !== "object" || value === null || !("kind" in value)) return DEFAULT_CHOICE;
  const { kind } = value;
  const payload = "value" in value ? value.value : undefined;
  if (kind === "Auto" || kind === "System") return { kind };
  if (kind === "Known" && EDITORS.some((e) => e === payload)) return { kind, value: payload as Editor };
  if (kind === "Custom" && typeof payload === "string") return { kind, value: payload };
  return DEFAULT_CHOICE;
}

/** What "Open in the editor" says it opens with, for the button's tooltip. */
export function choiceLabel(choice: EditorChoice, auto: Editor | null, m: Messages = t()): string {
  switch (choice.kind) {
    case "Auto":
      return auto ? editorName(auto) : m.editor.systemApp;
    case "Known":
      return editorName(choice.value);
    case "System":
      return m.editor.systemApp;
    case "Custom":
      return choice.value.trim().split(/\s+/)[0] || m.editor.custom;
  }
}

/**
 * The line of the new file where a diff's first change is, to open the editor there: the first
 * added line, or for a change that only deletes, the line that now follows the deleted ones.
 * Null when there are no hunks.
 */
export function firstChangedLine(hunks: readonly Hunk[]): number | null {
  const hunk = hunks[0];
  if (!hunk) return null;
  let next = hunk.newStart;
  for (const line of hunk.lines) {
    if (line.kind !== "Context") return Math.max(1, next);
    if (line.newNo !== null) next = line.newNo + 1;
  }
  return Math.max(1, hunk.newStart);
}
