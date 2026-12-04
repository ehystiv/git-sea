import type { Diagnostics } from "../../lib/bindings";

/** What the settings that matter in a bug report are set to. */
export interface DiagnosticSettings {
  language: string;
  theme: string;
  autoFetch: boolean;
  autoCheck: boolean;
}

/** Plain text for a bug report: version, system, git and the settings, one per line. */
export function formatDiagnostics(info: Diagnostics, settings: DiagnosticSettings, userAgent: string): string {
  const onOff = (on: boolean) => (on ? "on" : "off");
  return [
    `git-sea ${info.appVersion}`,
    `System: ${info.os} ${info.arch}`,
    `Git: ${info.git ?? "not found"}`,
    `Web view: ${userAgent}`,
    `Language: ${settings.language} · Theme: ${settings.theme}`,
    `Background fetch: ${onOff(settings.autoFetch)} · Update check: ${onOff(settings.autoCheck)}`,
  ].join("\n");
}
