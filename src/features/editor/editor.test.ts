import { describe, expect, it } from "vitest";
import type { DiffLine, Hunk } from "../../lib/bindings";
import { en } from "../../lib/i18n/en";
import { choiceLabel, firstChangedLine, parseChoice } from "./editor";

function line(kind: DiffLine["kind"], oldNo: number | null, newNo: number | null): DiffLine {
  return { kind, oldNo, newNo, text: "" };
}

function hunk(newStart: number, lines: DiffLine[]): Hunk {
  return { oldStart: newStart, oldLines: 0, newStart, newLines: 0, lines };
}

describe("firstChangedLine", () => {
  it("is the first added line", () => {
    expect(firstChangedLine([hunk(10, [line("Context", 10, 10), line("Context", 11, 11), line("Add", null, 12)])])).toBe(12);
  });

  it("is the line after the deleted ones when the change only deletes", () => {
    expect(firstChangedLine([hunk(4, [line("Context", 4, 4), line("Del", 5, null), line("Del", 6, null), line("Context", 7, 5)])])).toBe(5);
  });

  it("is the first line when the file starts with the change", () => {
    expect(firstChangedLine([hunk(1, [line("Add", null, 1)])])).toBe(1);
    expect(firstChangedLine([hunk(0, [line("Del", 1, null)])])).toBe(1);
  });

  it("is null without hunks", () => {
    expect(firstChangedLine([])).toBeNull();
  });
});

describe("parseChoice", () => {
  it("keeps the choices it knows", () => {
    expect(parseChoice({ kind: "Known", value: "Zed" })).toEqual({ kind: "Known", value: "Zed" });
    expect(parseChoice({ kind: "Custom", value: "idea {file}" })).toEqual({ kind: "Custom", value: "idea {file}" });
    expect(parseChoice({ kind: "System" })).toEqual({ kind: "System" });
  });

  it("falls back to Auto for anything else", () => {
    expect(parseChoice({ kind: "Known", value: "Notepad" })).toEqual({ kind: "Auto" });
    expect(parseChoice("code")).toEqual({ kind: "Auto" });
    expect(parseChoice(null)).toEqual({ kind: "Auto" });
  });
});

describe("choiceLabel", () => {
  it("names the editor the button opens", () => {
    expect(choiceLabel({ kind: "Auto" }, "VsCode", en)).toBe("Visual Studio Code");
    expect(choiceLabel({ kind: "Auto" }, null, en)).toBe(en.editor.systemApp);
    expect(choiceLabel({ kind: "Custom", value: "  idea --line {line} {file}" }, null, en)).toBe("idea");
    expect(choiceLabel({ kind: "Known", value: "Sublime" }, "Zed", en)).toBe("Sublime Text");
  });
});
