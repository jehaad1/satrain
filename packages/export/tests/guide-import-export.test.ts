// @vitest-environment jsdom
import {
  build,
  type ClipboardPayload,
  createContentEngine,
  createEditor,
  type JSONObject,
  type SatrainEditor,
} from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  csvToTable,
  fromDocx,
  fromXlsx,
  tableRows,
  tableToCsv,
  tableToXlsx,
  toDocx,
} from "../src/index.ts";

const { p, text, doc } = build;
const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
function mount(options: Parameters<typeof createEditor>[0] = {}): SatrainEditor {
  const editor = createEditor({ preset: "blocks", ...options });
  editor.mount(document.body.appendChild(document.createElement("div")));
  open.push(editor);
  return editor;
}
const cell = (type: string, value: string): JSONObject => ({ type, content: [p(text(value))] });
const table = (rows: readonly (readonly string[])[]): JSONObject => ({
  type: "table",
  content: rows.map((r, i) => ({
    type: "tableRow",
    content: r.map((v) => cell(i === 0 ? "tableHeader" : "tableCell", v)),
  })),
});
const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("docs/guide/import-export.md · Word", () => {
  const picture = () => toDocx(doc({ type: "image", attrs: { src: PIXEL, alt: "dot" } })).bytes;

  it("can send each picture through the editor uploader before replacing the document", async () => {
    const url = "https://cdn.test/saved.png";
    const sign = vi.fn(async () => ({ url: "https://upload.test/put", publicUrl: url }));
    const editor = mount({
      uploader: { sign },
      uploads: { transport: async () => ({ status: 200 }) },
    });
    const imported = await fromDocx(picture(), { images: editor.uploads.storeFile });
    editor.setContent(imported.json);
    expect(sign).toHaveBeenCalledTimes(1);
    expect(imported.assets[0]?.src).toBe(url);
    expect(editor.getHTML()).toContain(url);
    expect(editor.getHTML()).toContain("dot");
  });

  it("takes the address from the host and rejects missing or unusable addresses", async () => {
    const bytes = picture();
    const imported = await fromDocx(bytes, { images: (file) => `/media/${file.name}` });
    expect(imported.assets[0]?.src).toBe("/media/image1.png");
    expect(JSON.stringify(imported.json)).toContain("/media/image1.png");
    for (const src of [
      null,
      "",
      "docx-asset:lost",
      "javascript:void(0)",
      "data:image/svg+xml;base64,YQ==",
    ]) {
      await expect(fromDocx(bytes, { images: async () => src })).rejects.toThrow();
    }
    await expect(
      fromDocx(bytes, {
        images: async () => {
          throw new Error("offline");
        },
      }),
    ).rejects.toThrow("offline");
  });

  it("a picture above 8 MB is named in the report, the words come in, and a host can store it", async () => {
    const bytes = toDocx(doc(p(text("words")), { type: "image", attrs: { src: "/large" } }), {
      assets: new Map([
        ["/large", { mime: "image/png", bytes: new Uint8Array(8 * 1024 * 1024 + 1) }],
      ]),
    }).bytes;
    const alone = await fromDocx(bytes);
    expect(JSON.stringify(alone.json)).toContain("words");
    expect(alone.report.losses).toContainEqual(expect.objectContaining({ type: "image" }));
    expect((await fromDocx(bytes, { images: () => "/stored" })).assets[0]?.src).toBe("/stored");
  });

  it("the sample: out, in again, and the pictures can still be given their new address", async () => {
    const editor = mount({
      content: doc(p(text("Plan for the week")), { type: "image", attrs: { src: PIXEL } }),
    });
    const { bytes, report } = toDocx(editor.getJSON(), { title: "Plan" });
    expect(bytes.length).toBeGreaterThan(0);
    expect(report.losses).toBeDefined();
    const imported = await fromDocx(new Uint8Array(bytes));
    editor.setContent(imported.json);
    expect(editor.getText()).toContain("Plan for the week");
    expect(imported.assets).toHaveLength(1);
    expect(imported.assets[0]?.src).toBe(PIXEL);
    expect(editor.getHTML()).toContain(PIXEL);
    expect(JSON.stringify(editor.getJSON())).toContain(String(imported.assets[0]?.src));
  });
});

describe("docs/guide/import-export.md · tables", () => {
  it("the CSV sample, with the mark for Excel", () => {
    const csv = tableToCsv(table([["name", "city"]]), { bom: true });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const back = csvToTable("name,age\nAda,36", { onLoss: () => undefined });
    expect(tableRows(back)).toEqual([
      ["name", "age"],
      ["Ada", "36"],
    ]);
  });

  it("reads 5,000 rows and 100 columns and says what was beyond", () => {
    const lost: unknown[] = [];
    const rows = tableRows(
      csvToTable(Array.from({ length: 5001 }, (_, i) => `r${i}`).join("\n"), {
        onLoss: (l) => lost.push(...l),
      }),
    );
    expect(rows).toHaveLength(5000);
    expect(lost.length).toBeGreaterThan(0);
    lost.length = 0;
    const wide = csvToTable(Array.from({ length: 101 }, (_, i) => `c${i}`).join(","), {
      onLoss: (l) => lost.push(...l),
    });
    expect(tableRows(wide)[0]).toHaveLength(100);
    expect(lost.length).toBeGreaterThan(0);
  });

  it("reads a file that Excel saved in the older Arabic Windows encoding", () => {
    // "مرحبا" in windows-1256.
    const bytes = new Uint8Array([0x6e, 0x0a, 0xe3, 0xd1, 0xcd, 0xc8, 0xc7]);
    expect(tableRows(csvToTable(bytes))[1]).toEqual(["مرحبا"]);
  });

  it("007 and phone numbers stay text through Excel, and formulas are made safe", async () => {
    const rows = [
      ["code", "phone", "note"],
      ["007", "+966500000000", "=1+1"],
    ];
    const { json } = await fromXlsx(tableToXlsx(table(rows)));
    const got = JSON.stringify(json);
    expect(got).toContain('"007"');
    expect(got).toContain("+966500000000");
    expect(tableToCsv(table(rows))).toContain("'=1+1");
  });
});

describe("docs/guide/import-export.md · HTML and Markdown", () => {
  const engine = createContentEngine({ preset: "blocks" });
  const coloured = doc(
    p(text("red", build.mark("textColor", { color: "red" })), text(" and plain")),
  );

  it("the content engine sample, and report.losses lists what plain Markdown drops", () => {
    const { json } = engine.load(coloured);
    expect(engine.toHTML(json)).toContain("red");
    const { output, report } = engine.toMarkdown(json);
    expect(output).toContain("and plain");
    expect(JSON.stringify(report.losses)).toContain("textColor");
    expect(mount({ content: coloured }).getHTML()).toContain("red");
  });

  it("Markdown with the sidecar and lossless HTML open again with nothing lost", () => {
    const { json } = engine.load(coloured);
    const markdown = engine.toMarkdown(json, { sidecar: true }).output;
    expect(engine.load(markdown, "markdown").json).toEqual(json);
    const page = engine.toHTMLLossless(json);
    const back = engine.fromHTMLLossless(page);
    expect(back.exact).toBe(true);
    expect(back.json).toEqual(json);
    const edited = engine.fromHTMLLossless(page.replace("and plain", "and changed"));
    expect(edited.exact).toBe(false);
    expect(JSON.stringify(edited.json)).toContain("and changed");
  });
});

describe("docs/guide/import-export.md · paste", () => {
  const html =
    '<p><span style="color:#ff0000">red</span></p><img src="https://elsewhere.test/a.png" alt="far">';

  // The rules of pasting are fetched with the first paste, so what lands is waited for.
  const pasted = async (editor: SatrainEditor, payload: ClipboardPayload): Promise<string> => {
    editor.clipboard.paste(payload);
    await vi.waitFor(() => expect(editor.getText().trim()).not.toBe(""));
    return JSON.stringify(editor.getJSON());
  };

  it("colors drop, remote images drop, a newline makes a paragraph, Markdown stays text", async () => {
    const paste = { colors: "drop", remoteImages: "drop", lineBreaks: "paragraph" } as const;
    const got = await pasted(mount({ paste }), { html });
    expect(got).not.toContain("textColor");
    expect(got).not.toContain("elsewhere.test");
    const lines = mount({ paste });
    await pasted(lines, { text: "one\ntwo" });
    expect(lines.blocks.list().map((b) => b.type)).toEqual(["paragraph", "paragraph"]);
    const literal = mount({ paste: { markdown: "never" } });
    await pasted(literal, { text: "# not a heading" });
    expect(literal.getText()).toContain("# not a heading");
  });

  it("map, the default, takes the nearest color of the editor", async () => {
    expect(await pasted(mount(), { html })).toContain('"color":"red"');
  });
});
