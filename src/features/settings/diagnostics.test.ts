import { describe, expect, it } from "vitest";
import { formatDiagnostics } from "./diagnostics";

describe("formatDiagnostics", () => {
  const settings = { language: "system", theme: "dark", autoFetch: true, autoCheck: false };

  it("lists version, system, git and settings, one per line", () => {
    const text = formatDiagnostics({ appVersion: "0.5.0", os: "macos", arch: "aarch64", git: "git version 2.47.1" }, settings, "UA");
    expect(text.split("\n")).toEqual([
      "git-sea 0.5.0",
      "System: macos aarch64",
      "Git: git version 2.47.1",
      "Web view: UA",
      "Language: system · Theme: dark",
      "Background fetch: on · Update check: off",
    ]);
  });

  it("says when git is missing", () => {
    expect(formatDiagnostics({ appVersion: "0.5.0", os: "linux", arch: "x86_64", git: null }, settings, "UA")).toContain("Git: not found");
  });
});
