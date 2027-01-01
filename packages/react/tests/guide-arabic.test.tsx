import { build, LOCALES, type LocaleDefinition, type SatrainEditor } from "@satrain/core";
import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Editor } from "../src/index.ts";
import { MiniEditor } from "../src/profiles.tsx";

const wait = (ms = 150): Promise<void> => act(() => new Promise<void>((ok) => setTimeout(ok, ms)));
async function open(props: Partial<React.ComponentProps<typeof Editor>>): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  render(<Editor preset="blocks" {...props} onReady={(e) => (editor = e)} />);
  await wait();
  if (!editor) throw new Error("no editor");
  return editor;
}
const root = (): HTMLElement => {
  const found = document.body.querySelector<HTMLElement>(".satrain-root");
  if (!found) throw new Error("no root");
  return found;
};
const blockDirs = (e: SatrainEditor): (string | null)[] =>
  [...e.tiptap.view.dom.children].map(
    (c) => c.getAttribute("dir") ?? c.getAttribute("data-auto-dir"),
  );
const mixed = build.doc(build.p(build.text("مرحبا")), build.p(build.text("Hello")));

describe("docs/guide/arabic.md", () => {
  it("locale ar turns the frame and names it in Arabic; each block finds its own direction", async () => {
    const editor = await open({ locale: "ar", content: mixed });
    expect(root().closest("[dir]")?.getAttribute("dir")).toBe("rtl");
    expect(editor.t.t("slash.empty")).toMatch(/[\u0600-\u06ff]/);
    // The stylesheet does it (`unicode-bidi: plaintext`); the editor DOM says it for the block under the caret.
    expect(blockDirs(editor)).toEqual(["rtl", null]);
    await act(async () => editor.commands.focus("end"));
    await wait();
    expect(blockDirs(editor)[1]).toBe("ltr");
  });

  it('dir="rtl" forces one direction for all blocks', async () => {
    const editor = await open({ dir: "rtl", content: mixed });
    expect(editor.dir).toBe("rtl");
    expect(blockDirs(editor).filter((d) => d === "ltr")).toEqual([]);
  });

  it("the small editors take the language from LOCALES.ar", async () => {
    let editor: SatrainEditor | undefined;
    render(<MiniEditor locale={LOCALES.ar} onReady={(e) => (editor = e)} />);
    await wait();
    expect(editor?.locale).toBe("ar");
    expect(editor?.t.t("slash.empty")).toMatch(/[\u0600-\u06ff]/);
  });

  it('numerals="arab" changes what is shown, not what is stored', async () => {
    const editor = await open({ locale: "ar", numerals: "arab" });
    await act(async () => editor.setContent("1. واحد 2", { contentType: "markdown" }));
    expect(root().closest("[data-satrain-numerals]")?.getAttribute("data-satrain-numerals")).toBe(
      "arab",
    );
    expect(editor.getText()).toContain("2");
    expect(editor.t.number(12)).toBe("١٢");
  });

  it("Find ignores diacritics and joins forms of the same letter", async () => {
    const content = build.doc(build.p(build.text("قال مُحَمَّد إلى أحمد")));
    const editor = await open({ content });
    expect(editor.search.setQuery({ term: "محمد" }).matches).toHaveLength(1);
    expect(editor.search.setQuery({ term: "احمد" }).matches).toHaveLength(1);
  });

  it("a few words of a built-in language are changed the same way", async () => {
    const ours = { ...LOCALES.ar, messages: { ...LOCALES.ar.messages, "slash.empty": "لا شيء" } };
    const editor = await open({ locale: ours });
    expect(editor.t.t("slash.empty")).toBe("لا شيء");
    expect(editor.dir).toBe("rtl");
  });

  it("the German locale of the guide is German to the editor and to the page", async () => {
    const german = {
      ...LOCALES.en,
      id: "de",
      messages: { ...LOCALES.en.messages, "slash.empty": "Nichts gefunden" },
    } satisfies LocaleDefinition;
    const editor = await open({ locale: german });
    expect(editor.t.t("slash.empty")).toBe("Nichts gefunden");
    expect(editor.locale).toBe("de");
    expect(document.body.querySelector("[lang]")?.getAttribute("lang")).toBe("de");
  });
});
