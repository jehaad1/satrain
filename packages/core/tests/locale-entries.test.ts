import { describe, expect, it } from "vitest";
import { createEditor as createFull, LOCALES } from "../src/index.ts";
import { createEditor as createLean, FIRST_LOCALES, MORE_MESSAGES } from "../src/lean.ts";
import { comment } from "../src/profiles.ts";

describe("EC-PKG-08 · locales: the full entries resolve names, the lean entries stay English-only", () => {
  it('the full entry resolves locale: "ar" to the Arabic catalogue (right-to-left, translated messages)', () => {
    const e = createFull({ preset: "comment", locale: "ar" });
    expect(e.locale).toBe("ar");
    expect(e.dir).toBe("rtl");
    expect(e.t.t("search.find")).not.toBe(createFull({ preset: "comment" }).t.t("search.find"));
    e.destroy();
  });

  it("a lean editor does not carry the Arabic catalogue: the name falls back to English …", () => {
    const e = createLean({ ...comment, locale: "ar" });
    expect(e.locale).toBe("en");
    expect(e.dir).toBe("ltr");
    e.destroy();
  });

  it("… and takes a definition when the host wants Arabic", () => {
    const ar = LOCALES["ar"];
    expect(ar).toBeDefined();
    const e = createLean({ ...comment, ...(ar ? { locale: ar } : {}) });
    expect(e.locale).toBe("ar");
    expect(e.dir).toBe("rtl");
    e.destroy();
  });

  it("an unknown id is English everywhere", () => {
    expect(createFull({ preset: "comment", locale: "xx" }).locale).toBe("en");
  });

  it("the full editor has every word from the start, in both languages", () => {
    for (const locale of ["en", "ar"]) {
      const e = createFull({ preset: "comment", locale });
      for (const [key, value] of Object.entries(LOCALES[locale]?.messages ?? {}))
        if (!value.includes("{")) expect(e.t.tx(key), key).toBe(value);
      e.destroy();
    }
  });

  it("a lean editor starts with the words of its first paint and takes the others when asked", () => {
    const e = createLean({ ...comment, locale: FIRST_LOCALES["ar"] ?? "ar" });
    expect(e.t.t("editor.label")).toBe(LOCALES["ar"]?.messages["editor.label"]);
    expect(e.t.has("comment.title")).toBe(false);
    e.t.extend(MORE_MESSAGES);
    expect(e.t.t("comment.title")).toBe(LOCALES["ar"]?.messages["comment.title"]);
    e.destroy();
  });
});
