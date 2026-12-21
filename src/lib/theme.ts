import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nextMode, parseContrast, parseMode, resolveContrast, resolveTheme, type ContrastMode, type ThemeMode } from "./themeLogic";

/** Fired on `window` after the theme attribute changed, for canvases that read colours from CSS. */
export const THEME_CHANGED = "git-sea:theme-changed";

interface ThemeStore {
  mode: ThemeMode;
  /** High contrast applies to both the light and the dark theme. */
  contrast: ContrastMode;
  cycle: () => void;
  setMode: (mode: ThemeMode) => void;
  setContrast: (contrast: ContrastMode) => void;
}

export const useTheme = create<ThemeStore>()(
  persist(
    (set) => ({
      mode: "system",
      contrast: "system",
      cycle: () => set((s) => ({ mode: nextMode(s.mode) })),
      setMode: (mode) => set({ mode }),
      setContrast: (contrast) => set({ contrast }),
    }),
    {
      name: "git-sea:theme",
      partialize: (s) => ({ mode: s.mode, contrast: s.contrast }),
      merge: (stored, current) => {
        const saved = stored as Partial<ThemeStore> | null;
        return { ...current, mode: parseMode(saved?.mode), contrast: parseContrast(saved?.contrast) };
      },
    },
  ),
);

const DARK_QUERY = "(prefers-color-scheme: dark)";
const MORE_CONTRAST_QUERY = "(prefers-contrast: more)";

function apply(mode: ThemeMode, contrastMode: ContrastMode): void {
  const root = document.documentElement;
  const theme = resolveTheme(mode, window.matchMedia(DARK_QUERY).matches);
  const contrast = resolveContrast(contrastMode, window.matchMedia(MORE_CONTRAST_QUERY).matches);
  if (root.dataset.theme !== theme || root.dataset.contrast !== contrast) {
    root.dataset.theme = theme;
    root.dataset.contrast = contrast;
    window.dispatchEvent(new Event(THEME_CHANGED));
  }
  // The native window material (sidebar vibrancy) has its own theme: keep it in step with the page.
  if ("__TAURI_INTERNALS__" in window) {
    void import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().setTheme(mode === "system" ? null : mode))
      .catch(() => undefined);
  }
}

/** Sets `data-theme` and `data-contrast` on the root and keeps them up to date. Call once, before the first render. */
export function initTheme(): void {
  const update = () => {
    const { mode, contrast } = useTheme.getState();
    apply(mode, contrast);
  };
  update();
  useTheme.subscribe(update);
  window.matchMedia(DARK_QUERY).addEventListener("change", update);
  window.matchMedia(MORE_CONTRAST_QUERY).addEventListener("change", update);
}

/** Re-runs `callback` whenever the theme changes. */
export function useThemeChanged(callback: () => void): void {
  useEffect(() => {
    window.addEventListener(THEME_CHANGED, callback);
    return () => window.removeEventListener(THEME_CHANGED, callback);
  }, [callback]);
}
