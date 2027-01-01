// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryAuthority, sharedMark, sharedNode } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  type JSONObject,
  openOtSync,
  type SatrainEditor,
} from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
});

const cell = (attrs: JSONObject = {}): JSONObject => ({
  type: "tableCell",
  attrs,
  content: [build.p(build.text("a"))],
});
const table = (...cells: JSONObject[]): JSONObject => ({
  type: "table",
  content: [{ type: "tableRow", content: cells }],
});

/** An editor on a page of others, and a way to send steps no editor of ours would make. */
async function page(...content: JSONObject[]) {
  const start = engine.load(build.doc(...content)).json;
  const authority = createMemoryAuthority(engine.compiled.schema, start);
  const sync = await openOtSync({ transport: authority, clientId: "ada" });
  const editor = createEditor({ preset: "blocks", sync });
  open.push(editor);
  const send = async (...steps: JSONObject[]): Promise<void> => {
    const { version } = await authority.load();
    await authority.submit(version, steps, "eve");
    await sync.flush();
    await new Promise((r) => setTimeout(r, 20));
    await sync.flush();
  };
  /** The first node of this kind: what it has, and where it is. */
  const first = (type: string) => {
    const found: { attrs: Record<string, unknown>; pos: number }[] = [];
    editor.tiptap.state.doc.descendants((node, pos) => {
      if (node.type.name === type) found.push({ attrs: node.attrs, pos });
    });
    if (!found[0]) throw new Error(`no ${type}`);
    return found[0];
  };
  return { editor, send, first };
}

describe("EC-SEC-19 what others write into a shared document cannot stop the page (steps)", () => {
  it("in a block that comes with a step", async () => {
    const { send, first, editor } = await page(build.p(build.text("hello")));
    const content = [table(cell({ colspan: 100_000, rowspan: -4 }))];
    await send({ stepType: "replace", from: 0, to: 0, slice: { content } });
    expect(first("tableCell").attrs).toMatchObject({ colspan: 50, rowspan: 1 });
    expect(editor.getText()).toContain("hello");
  });

  it("in one attribute that is changed, whatever came before it in the same message", async () => {
    const { send, first } = await page(table(cell()), build.p());
    const { pos } = first("tableCell");
    await send(
      { stepType: "replace", from: 0, to: 0, slice: { content: [build.p(build.text("ab"))] } },
      { stepType: "attr", pos: pos + 4, attr: "colspan", value: 100_000 },
    );
    expect(first("tableCell").attrs["colspan"]).toBe(50);
  });

  it("a proper change of one attribute stays as it is", async () => {
    const { send, first } = await page(build.p(build.text("hello")));
    await send({ stepType: "attr", pos: 0, attr: "textAlign", value: "center" });
    expect(first("paragraph").attrs["textAlign"]).toBe("center");
  });
});

describe("EC-SEC-19 the nodes and marks of a shared document", () => {
  const { schema } = (() => {
    const editor = createEditor({ preset: "blocks" });
    open.push(editor);
    return editor.tiptap;
  })();

  it("a node has no list where none belongs, and keeps its id", () => {
    const made = (type: string, attrs: JSONObject) => sharedNode(schema, type, attrs, [], "1-1");
    expect(made("mention", { label: ["b", "x"] }).nodes[0]?.attrs["label"]).toBe("");
    const line = made("paragraph", { id: "old id", textAlign: ["b"] }).nodes[0];
    expect(line?.attrs).toMatchObject({ id: "old id", textAlign: null });
  });

  it("words stay as they are, also odd ones: every page has to be the same", () => {
    const odd = { icon: "🔥", iconKind: null, textColor: "red" };
    expect(sharedNode(schema, "callout", odd, [], "1-1").nodes[0]?.attrs).toMatchObject(odd);
    const cells = { colspan: 1, colwidth: [120, 80] };
    expect(sharedNode(schema, "tableCell", cells, [], "1-1").nodes[0]?.attrs).toMatchObject(cells);
  });

  it("a mark keeps its words, and has no list where none belongs", () => {
    expect(sharedMark(schema, "nobody-knows-it", {})).toBeNull();
    const href = "https://example.com";
    expect(sharedMark(schema, "link", { href, title: ["b"] })?.attrs).toMatchObject({
      href,
      title: null,
    });
  });
});
