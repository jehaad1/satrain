import { expect, it, vi } from "vitest";
import { builtinFeatureList } from "../src/features/index.ts";
import { enBlocks } from "../src/i18n/locales/en-blocks.ts";
import { createEditor, defineFeature, FIRST_LOCALES } from "../src/lean.ts";
import { chat } from "../src/profiles.ts";

const NEEDS_THEM =
  "table image video audio file embed bookmark math toggle callout columns pageBreak toc noteLink island database";

it("a larger block brings its words, in the editor's language; a small profile goes without", () => {
  const locale = FIRST_LOCALES["ar"] ?? "ar";
  const small = createEditor({ ...chat, locale });
  expect(Object.keys(enBlocks).filter((key) => small.t.has(key))).toEqual([]);
  small.destroy();
  const big = NEEDS_THEM.split(" ");
  for (const id of big) {
    const features = Object.fromEntries(big.map((other) => [other, other === id]));
    const e = createEditor({ preset: "blocks", catalogue: builtinFeatureList, features, locale });
    expect(e.t.t("media.retry"), id).toBe("حاول مرة أخرى");
    for (const key of Object.keys(enBlocks)) expect(e.t.has(key), `${id}: ${key}`).toBe(true);
    e.destroy();
  }
});

it("the host's own words win over the ones a block brings, and English fills what is missing", () => {
  const messages = { "media.retry": "Encore" };
  const e = createEditor({
    preset: "blocks",
    catalogue: builtinFeatureList,
    locale: { id: "fr", dir: "ltr", messages, status: "beta" },
  });
  expect(e.t.t("media.retry")).toBe("Encore");
  expect(e.t.t("math.empty")).toBe("Empty equation");
  e.destroy();
});

it("the words are there while a feature builds its extensions, its own and those of a custom one", () => {
  const seen: string[] = [];
  const custom = defineFeature({
    id: "custom",
    group: "inline",
    messages: { en: { "custom.name": "Mine" } },
    extensions: ({ t }) => {
      seen.push(t.tx("custom.name"), t.t("media.retry"));
      return [];
    },
  });
  const extend = [custom];
  createEditor({ preset: "blocks", catalogue: builtinFeatureList, extend }).destroy();
  expect(seen).toEqual(["Mine", "Try again"]);
});

it("the words of a block follow the language of an open editor, and come back", async () => {
  const e = createEditor({ preset: "blocks", catalogue: builtinFeatureList });
  const { ar, en } = FIRST_LOCALES;
  if (!ar || !en) throw new Error("both languages are built in");
  expect(e.t.t("media.retry")).toBe("Try again");
  e.setLocale(ar);
  await vi.waitFor(() => expect(e.t.t("media.retry")).toBe("حاول مرة أخرى"));
  e.setLocale(en);
  await vi.waitFor(() => expect(e.t.t("media.retry")).toBe("Try again"));
  e.destroy();
});
