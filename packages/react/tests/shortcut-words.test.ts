import { LOCALES } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { SHORTCUT_MESSAGES } from "../src/commands/shortcut-words.ts";

const FORMATS = {
  "bold.toggleBold": "mark.bold",
  "italic.toggleItalic": "mark.italic",
  "underline.toggleUnderline": "mark.underline",
  "strike.toggleStrike": "mark.strike",
  "code.toggleCode": "mark.code",
  "highlight.toggleHighlight": "mark.highlight",
  "superscript.toggleSuperscript": "mark.superscript",
  "subscript.toggleSubscript": "mark.subscript",
} as const;

describe("the shortcuts list", () => {
  it.each(["en", "ar"] as const)("calls every format what the toolbar calls it (%s)", (lang) => {
    const words = Object.entries(SHORTCUT_MESSAGES[lang] ?? {});
    for (const [id, key] of Object.entries(FORMATS))
      expect(words.find(([name]) => name.endsWith(id))?.[1], id).toBe(LOCALES[lang].messages[key]);
  });
});
