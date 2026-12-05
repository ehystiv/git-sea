/** Where a key press happened, as far as the replay's shortcuts care. */
export interface KeyContext {
  /** The tab that shows the replay is the one in use (not hidden, not the other half of a split). */
  active: boolean;
  /** An export is running. */
  busy: boolean;
  /** The focus is in a text field, where Space types a space. */
  typing: boolean;
  /** The focus is on a button, where Space presses it. */
  onButton: boolean;
  /** The key was pressed inside another dialog, such as the settings. */
  inOtherDialog: boolean;
}

export type ReplayKeyAction = "cancel" | "close" | "toggle" | null;

/** What a key does to the replay: Escape stops an export or closes it, Space plays or pauses. */
export function replayKeyAction(key: string, context: KeyContext): ReplayKeyAction {
  if (!context.active || context.inOtherDialog) return null;
  if (key === "Escape") return context.busy ? "cancel" : "close";
  if (key === " " && !context.busy && !context.onButton && !context.typing) return "toggle";
  return null;
}

/** The parts of `KeyContext` that come from the event's target. */
export function targetContext(target: EventTarget | null, own: Element | null): Pick<KeyContext, "typing" | "onButton" | "inOtherDialog"> {
  if (!(target instanceof HTMLElement)) return { typing: false, onButton: false, inOtherDialog: false };
  const dialog = target.closest('[role="dialog"]');
  return {
    typing: target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable,
    onButton: target.tagName === "BUTTON",
    inOtherDialog: dialog !== null && dialog !== own,
  };
}
