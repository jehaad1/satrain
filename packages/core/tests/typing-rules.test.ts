// @vitest-environment jsdom
import { caretIn, outline, type } from "@satrain/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  build,
  createEditor,
  findLocale,
  type JSONObject,
  LOCALES,
  type SatrainEditor,
} from "../src/index.ts";
import { BlockRangeSelection } from "../src/kernel/index.ts";

const T = build.text;
let editor: SatrainEditor | undefined;
afterEach(() => {
  editor?.destroy();
  editor = undefined;
  document.body.replaceChildren();
});
function mk(...blocks: JSONObject[]): SatrainEditor {
  editor = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  editor.mount(document.body.appendChild(document.createElement("div")));
  editor.tiptap.commands.setTextSelection(1);
  return editor;
}
const press = (e: SatrainEditor, key: string): void => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  e.tiptap.view.someProp("handleKeyDown", (f) => f(e.tiptap.view, event));
};
const marks = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.isText) for (const m of n.marks) out.push(`${m.type.name}:${n.text}`);
  });
  return out;
};

describe("EC-INP-33 a star with a space beside it is a star", () => {
  it.each([
    ["2 * 3 * 4 = 24", []],
    ["a ** b ** c ", []],
    ["x ~~ y ~~ z ", []],
    ["see *this* ", ["italic:this"]],
    ["see **this one** ", ["bold:this one"]],
    ["see ~~this~~ ", ["strike:this"]],
  ])("%s", (keys, expected) => {
    const e = mk(build.p());
    type(e, keys);
    expect(marks(e)).toEqual(expected);
    if (expected.length === 0) expect(e.getText()).toBe(keys);
  });
});

describe("EC-INP-34 Enter behind a fence opens the code block", () => {
  it.each([
    ["```", null],
    ["```python", "python"],
  ])("%s", (keys, language) => {
    const e = mk(build.p());
    type(e, keys);
    press(e, "Enter");
    const [block = {}] = e.getJSON()["content"] as JSONObject[]; // as-ok: the only block
    expect(block["type"]).toBe("codeBlock");
    expect((block["attrs"] as JSONObject | undefined)?.["language"] ?? null).toBe(language);
    e.commands.undo();
    expect(e.getText()).toBe(keys);
  });
  it("leaves words that only begin like one", () => {
    const e = mk(build.p());
    type(e, "see ```js");
    press(e, "Enter");
    expect(outline(e)).not.toContain("code");
  });
});

describe("EC-SEL-12 where the caret goes when blocks are deleted", () => {
  const three = (): SatrainEditor => mk(...["one", "two", "three"].map((s) => build.p(T(s))));
  const remove = (e: SatrainEditor, word: string): string => {
    caretIn(e, word);
    const { $from } = e.tiptap.state.selection;
    e.tiptap.view.dispatch(
      e.tiptap.state.tr.setSelection(
        BlockRangeSelection.ofBlocks(e.tiptap.state.doc, $from.before(), $from.before()),
      ),
    );
    press(e, "Backspace");
    return e.tiptap.state.selection.$from.parent.textContent;
  };
  it("into the block after it, or before it at the end", async () => {
    await import("../src/features/behaviors/late-keys.ts");
    const e = three();
    e.focus();
    await vi.waitFor(() => expect(remove(three(), "two")).toBe("three"));
    expect(remove(three(), "three")).toBe("two");
  });
});

describe("EC-SEL-10 the hidden words of a closed toggle in a selection", () => {
  it("mark the whole toggle, and only while they are part of it", () => {
    const e = mk(
      build.node(
        "toggle",
        { id: "togtogtogtog" },
        build.node("toggleSummary", {}, T("summary")),
        build.node("toggleContent", {}, build.p(T("hidden"))),
      ),
      build.p(T("after")),
    );
    const marked = (): boolean =>
      e.tiptap.view.dom.querySelector(".satrain-toggle--covered") !== null;
    e.selection.set(3, 6);
    expect(marked()).toBe(false);
    e.selection.set(3, e.tiptap.state.doc.content.size - 1);
    expect(marked()).toBe(true);
    (e.tiptap.commands as { toggleOpen?: (pos: number) => boolean }).toggleOpen?.(3);
    expect(marked()).toBe(false);
  });
});

describe("EC-LOC-10 a language with a region", () => {
  it.each([
    ["ar-SA", "ar", "rtl", "ar-SA"],
    ["AR_eg", "ar", "rtl", "ar-EG"],
    ["en-GB", "en", "ltr", "en-GB"],
    ["ar", "ar", "rtl", undefined],
  ])("%s", (tag, id, dir, intl) => {
    expect(findLocale(LOCALES, tag)).toMatchObject({ id, dir, ...(intl ? { intl } : {}) });
    const e = createEditor({ locale: tag });
    expect([e.locale, e.t.dir]).toEqual([id, dir]);
    e.destroy();
  });
  it("EC-LOC-11 a tag of the same language and script is that language", () => {
    const known = Object.fromEntries(
      ["nb", "pt-BR", "pt-PT", "sr", "zh-CN", "zh-TW", "he"].map((id) => [
        id,
        { id, dir: "ltr", messages: {} } as const,
      ]),
    );
    const of = (tag: string) => findLocale(known, tag)?.id;
    expect(["no", "nn-NO", "nb-NO"].map(of)).toEqual(["nb", "nb", "nb"]);
    expect(["pt", "pt-BR", "pt-AO", "pt_MZ", "PT-pt"].map(of)).toEqual([
      "pt-BR",
      "pt-BR",
      "pt-PT",
      "pt-PT",
      "pt-PT",
    ]);
    expect(["zh", "zh-Hans", "zh-SG", "zh-Hans-HK"].map(of)).toEqual(Array(4).fill("zh-CN"));
    expect(["zh-Hant", "zh-HK", "zh-MO", "zh-TW"].map(of)).toEqual(Array(4).fill("zh-TW"));
    expect(["iw", "sr-RS"].map(of)).toEqual(["he", "sr"]);
    expect(findLocale(known, "zh-HK")?.intl).toBe("zh-HK");
    expect(["x", "", "de", "not a tag", "123"].map(of)).toEqual(Array(5).fill(undefined));
  });
  it("one nobody speaks here is English, and says so", () => {
    expect(findLocale(LOCALES, "xx-YY")).toBeUndefined();
    const warn = vi.fn();
    const e = createEditor({
      locale: "klingon",
      logger: { debug: vi.fn(), info: vi.fn(), warn, error: vi.fn() },
    });
    expect(e.locale).toBe("en");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("klingon"));
    e.destroy();
  });
});

describe("EC-DOC-02 spaces that were typed", () => {
  it("are there again after HTML", () => {
    const e = mk(build.p(T("    four")), build.p(T("behind  ")), build.p(T("a   b")), build.p());
    const was = outline(e);
    e.setContent(e.getHTML(), { contentType: "html" });
    expect(outline(e)).toBe(was);
  });
  it("the ones of another page's source are not", () => {
    const e = mk(build.p());
    e.setContent("<p>\n   a\n   b </p>\n\n<p>c</p>", { contentType: "html" });
    expect(e.getText()).toBe("a b\n\nc");
  });
});

describe("EC-LSS-38 a page over the limit is not cut without a word", () => {
  it("setContent refuses it and keeps the page that is there", () => {
    const e = createEditor({ limits: { maxBlocks: 2 }, content: build.doc(build.p(T("here"))) });
    const four = build.doc(...["a", "b", "c", "d"].map((s) => build.p(T(s))));
    const result = e.setContent(four);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("E_LIMIT");
    expect(e.getText()).toBe("here");
    e.destroy();
  });
});

describe("EC-LSS-39 what Markdown writes another way is in the report", () => {
  const lost = (...blocks: JSONObject[]): string[] => {
    const e = mk(...blocks);
    return e.getMarkdown().report.losses.flatMap((l) => l.attrs.map((a) => `${l.type}.${a}`));
  };
  const cell = (type: string): JSONObject => build.node(type, {}, build.p(T("x")));
  const row = (...cells: JSONObject[]): JSONObject => build.node("tableRow", {}, ...cells);
  const math = (latex: string): JSONObject => build.p({ type: "mathInline", attrs: { latex } });
  it("a table without a header", () => {
    expect(lost(build.node("table", {}, row(cell("tableCell"))))).toContain("table.no-header");
    expect(lost(build.node("table", {}, row(cell("tableHeader"))))).not.toContain(
      "table.no-header",
    );
  });
  it("a formula with a bare $, which stays one formula", () => {
    expect(lost(math("a$b"))).toContain("mathInline.latex");
    expect(lost(math("a\\$b"))).toEqual([]);
    const e = mk(math("a$b"));
    e.setContent(e.getMarkdown().output, { contentType: "markdown" });
    expect(JSON.stringify(e.getJSON())).toContain('"latex":"a\\\\$b"');
  });
});

describe("errors say what to do", () => {
  it("text that is not JSON", () => {
    const e = createEditor();
    const result = e.setContent("# Title");
    expect(result.ok ? "" : result.error.message).toContain('contentType: "markdown"');
    e.destroy();
  });
  it("blocks without a place", () => {
    const e = createEditor();
    // @ts-expect-error: the place is missing
    expect(() => e.blocks.insert({ type: "paragraph" })).toThrow(/where the blocks go/);
    e.destroy();
  });
});
