import { readdirSync } from "node:fs";
import { createEditor, type LocaleDefinition } from "@satrain/core";
import { describe, expect, it, vi } from "vitest";
import { allWords } from "../../tools/src/locales.ts";
import pkg from "../package.json" with { type: "json" };
import { LOCALE_LIST, loadLocale } from "../src/index.ts";
import { LOADERS } from "../src/loaders.ts";

const own = LOCALE_LIST.filter(({ id }) => id !== "en" && id !== "ar").map(({ id }) => id);

describe("EC-LOC-12 every language of the list is there, whole", () => {
  it("has a file of words, a module, an entry of the package and a loader", () => {
    const files = (folder: string): string[] =>
      readdirSync(new URL(`../src/${folder}`, import.meta.url))
        .map((f) => f.replace(/\.\w+$/, ""))
        .sort();
    const sorted = [...own].sort();
    expect(files("messages")).toEqual(sorted);
    expect(files("languages")).toEqual(sorted);
    expect(Object.keys(LOADERS).sort()).toEqual(sorted);
    const entries = Object.keys(pkg.exports).filter((e) => e !== "." && e !== "./package.json");
    expect(entries.map((e) => e.slice(2)).sort()).toEqual(sorted);
    expect(new Set(LOCALE_LIST.map((l) => l.name)).size).toBe(LOCALE_LIST.length);
  });

  it.each(own)(
    "%s has a word for everything the editor, the AI and the databases say",
    async (id) => {
      const en = await allWords("en");
      const { messages, dir } = await loadLocale(id);
      expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
      expect(dir).toBe(["he", "fa", "ur"].includes(id) ? "rtl" : "ltr");
      expect(Object.entries(messages).filter(([, word]) => !word?.trim())).toEqual([]);
    },
  );

  it("names, directions and tags are ones Intl knows", () => {
    for (const { id, name, english } of LOCALE_LIST) {
      expect(Intl.getCanonicalLocales(id)).toEqual([id]);
      expect(name.trim()).toBe(name);
      expect(english).not.toBe("");
    }
  });
});

describe("EC-LOC-13 a tag from the browser finds its language", () => {
  it.each([
    ["fr-CA", "fr", "fr-CA"],
    ["pt", "pt-BR", "pt"],
    ["zh-HK", "zh-TW", "zh-HK"],
    ["no", "nb", "no"],
    ["ar-SA", "ar", "ar-SA"],
    ["en-GB", "en", "en-GB"],
    ["tlh", "en", undefined],
    ["", "en", undefined],
  ])("%s", async (tag, id, intl) => {
    const found = await loadLocale(tag);
    expect(found.id).toBe(id);
    expect(found.intl).toBe(intl);
  });

  it("works in an editor, and a host changes single words of it", async () => {
    const fr = await loadLocale("fr");
    const mine: LocaleDefinition = {
      ...fr,
      messages: { ...fr.messages, "mark.bold": "Très gras" },
    };
    const editor = createEditor({ locale: mine });
    expect(editor.t.t("mark.bold")).toBe("Très gras");
    expect(editor.t.t("mark.italic")).toBe(fr.messages["mark.italic"]);
    editor.setLocale(await loadLocale("ur"));
    await vi.waitFor(() => expect([editor.locale, editor.t.dir]).toEqual(["ur", "rtl"]));
    editor.destroy();
  });
});
