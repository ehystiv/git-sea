export type ThemeMode = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_MODES: readonly ThemeMode[] = ["system", "light", "dark"];

export function resolveTheme(mode: ThemeMode, systemDark: boolean): ResolvedTheme {
  if (mode === "system") return systemDark ? "dark" : "light";
  return mode;
}

/** The mode the toggle switches to: system, then light, then dark, then back. */
export function nextMode(mode: ThemeMode): ThemeMode {
  const at = THEME_MODES.indexOf(mode);
  return THEME_MODES[(at + 1) % THEME_MODES.length] ?? "system";
}

/** Anything that is not a known mode (a stale or hand-edited stored value) falls back to the system. */
export function parseMode(value: unknown): ThemeMode {
  return THEME_MODES.find((mode) => mode === value) ?? "system";
}

/** Contrast of the colours: as the system asks (`prefers-contrast: more`), standard or high. */
export type ContrastMode = "system" | "standard" | "high";
export type ResolvedContrast = "standard" | "high";

export const CONTRAST_MODES: readonly ContrastMode[] = ["system", "standard", "high"];

export function resolveContrast(mode: ContrastMode, systemMore: boolean): ResolvedContrast {
  if (mode === "system") return systemMore ? "high" : "standard";
  return mode;
}

/** Anything that is not a known contrast falls back to the system. */
export function parseContrast(value: unknown): ContrastMode {
  return CONTRAST_MODES.find((mode) => mode === value) ?? "system";
}
