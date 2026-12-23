/**
 * Single-key shortcuts (j, k, b, 1…4) belong to the view in front: they must do nothing while the
 * user types or while a dialog covers the view. All of them listen on the window, so each asks here.
 */

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isTyping(target: Partial<HTMLElement> | null): boolean {
  return target !== null && (TYPING_TAGS.has(target.tagName ?? "") || target.isContentEditable === true);
}

/** Whether a dialog that blocks the window (settings, palette, update, tour) is open. */
export function modalOpen(page: Pick<Document, "querySelector"> = document): boolean {
  return page.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

/** Whether a key pressed on `target` is for the view, not for a text field or a dialog. */
export function isViewKey(target: EventTarget | null, page?: Pick<Document, "querySelector">): boolean {
  return !isTyping(target as Partial<HTMLElement> | null) && !modalOpen(page);
}
