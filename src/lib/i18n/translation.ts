import { en, type Messages } from "./en";

/**
 * A translation contributed for a language: the same shape as `Messages`, but any text may be left
 * out. A missing text shows in English, so a new English text never breaks a translation.
 */
export type Translation<T = Messages> = {
  [K in keyof T]?: T[K] extends (...args: never[]) => unknown ? T[K] : T[K] extends object ? Translation<T[K]> : T[K];
};

type Tree = { [key: string]: unknown };

const isTree = (value: unknown): value is Tree => typeof value === "object" && value !== null;

/** The texts of a translation, with English in place of each text it leaves out. */
export function withFallback(translation: Translation, reference: Messages = en): Messages {
  return merge(reference, translation) as Messages;
}

function merge(reference: Tree, translation: Tree | undefined): Tree {
  const out: Tree = {};
  for (const [key, value] of Object.entries(reference)) {
    const own = translation?.[key];
    out[key] = isTree(value) ? merge(value, isTree(own) ? own : undefined) : own !== undefined && kind(own) === kind(value) ? own : value;
  }
  return out;
}

const kind = (value: unknown): "fn" | "text" | "group" => (typeof value === "function" ? "fn" : isTree(value) ? "group" : "text");

/** Every text of `messages`, as a dotted path ("settings.title") with its kind: a plain text or a function. */
export function textPaths(messages: object, prefix = ""): string[] {
  return Object.entries(messages).flatMap(([key, value]) =>
    isTree(value) && typeof value !== "function" ? textPaths(value, `${prefix}${key}.`) : [`${prefix}${key}:${kind(value)}`],
  );
}

/** How a translation compares with English: the texts it leaves out, and those English does not have (or has as another kind). */
export function compare(translation: Translation, reference: Messages = en): { missing: string[]; extra: string[]; total: number } {
  const want = new Set(textPaths(reference));
  const have = new Set(textPaths(translation));
  return {
    missing: [...want].filter((path) => !have.has(path)),
    extra: [...have].filter((path) => !want.has(path)),
    total: want.size,
  };
}
