// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type SatrainEditor } from "../src/index.ts";

let editor: SatrainEditor | null = null;
afterEach(() => {
  editor?.destroy();
  document.body.replaceChildren();
});

/** Paste into an empty page; the alignment of every cell, row by row. */
async function aligned(payload: { text?: string; html?: string }): Promise<unknown[][]> {
  editor = createEditor({ preset: "blocks", content: build.doc(build.p()) });
  editor.mount(document.body.appendChild(document.createElement("div")));
  await editor.clipboard.paste(payload);
  const rows: unknown[][] = [];
  editor.tiptap.state.doc.descendants((node) => {
    if (node.type.name === "tableRow")
      rows.push(Array.from({ length: node.childCount }, (_, i) => node.child(i).attrs["align"]));
  });
  return rows;
}
const table = (...rows: string[]): string => `<table>${rows.join("")}</table>`;

describe("EC-TBL-08 · numbers in a pasted table line up at the end", () => {
  it("a column of numbers from a sheet, with its heading; words stay where they are", async () => {
    expect(await aligned({ text: "Item\tCost\nCar\t960 SAR\nTickets\t1,380 SAR" })).toEqual([
      [null, "right"],
      [null, "right"],
      [null, "right"],
    ]);
  });
  it("an Arabic table reads the other way: its end is the left side", async () => {
    const html = table(
      "<tr><th>البند</th><th>التكلفة</th></tr>",
      "<tr><td>السيارة</td><td>960 ريال</td></tr>",
      "<tr><td>التذاكر</td><td>٣٨٠</td></tr>",
    );
    expect(await aligned({ html })).toEqual([
      [null, "left"],
      [null, "left"],
      [null, "left"],
    ]);
  });
  it("one word among the numbers, a merged cell or an alignment of its own: nothing is changed", async () => {
    const mixed = table("<tr><td>a</td><td>1</td></tr>", "<tr><td>b</td><td>soon</td></tr>");
    expect((await aligned({ html: mixed })).flat()).toEqual([null, null, null, null]);
    editor?.destroy();
    const merged = table("<tr><td colspan='2'>1</td></tr>", "<tr><td>b</td><td>2</td></tr>");
    expect((await aligned({ html: merged })).flat()).toEqual([null, null, null]);
    editor?.destroy();
    const own = table(
      "<tr><td>a</td><td style='text-align:center'>1</td></tr>",
      "<tr><td>b</td><td>2</td></tr>",
    );
    expect((await aligned({ html: own })).flat()).toEqual([null, "center", null, null]);
  });
});
