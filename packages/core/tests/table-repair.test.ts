// @vitest-environment jsdom
import { seededRandom } from "@satrain/testing";
import { describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { TableMap } from "../src/kernel/tables.ts";
import { pass, room } from "./sync-room.ts";

const cell = (words: string, attrs: JSONObject = {}): JSONObject => ({
  type: "tableCell",
  attrs,
  content: [build.p(...(words ? [build.text(words)] : []))],
});
const table = (rows: readonly (readonly JSONObject[])[]): JSONObject => ({
  type: "table",
  content: rows.map((content) => ({ type: "tableRow", content: [...content] })),
});
const rowsOf = (e: SatrainEditor): string[][] => {
  const out: string[][] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.type.name === "tableRow") out.push(n.children.map((c) => c.textContent));
  });
  return out;
};

describe("EC-SYN-54 · a table whose rows do not fit together", () => {
  it("comes out whole whatever is wrong with it, keeps every word, and is left alone after that", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rand = seededRandom(seed * 977);
      const upTo = (n: number): number => 1 + Math.floor(rand() * n);
      let count = 0;
      const rows = Array.from({ length: upTo(4) }, () =>
        Array.from({ length: upTo(4) }, () =>
          cell(rand() < 0.6 ? `w${count++}` : "", { colspan: upTo(3), rowspan: upTo(3) }),
        ),
      );
      const e = createEditor({ preset: "blocks", content: build.doc(build.p(), build.p()) });
      const el = document.createElement("div");
      document.body.append(el);
      e.mount(el);
      const { state, view } = e.tiptap;
      view.dispatch(state.tr.insert(2, state.schema.nodeFromJSON(table(rows))));
      const whole = e.tiptap.state.doc.child(1);
      expect(whole.type.name, `seed ${seed}`).toBe("table");
      const wrong = (TableMap.get(whole).problems ?? []).filter(
        (x) => x.type !== "colwidth mismatch",
      );
      expect(wrong, `seed ${seed}`).toEqual([]);
      const words = rowsOf(e).flat().filter(Boolean);
      expect(words.sort(), `seed ${seed}`).toEqual(
        Array.from({ length: count }, (_, i) => `w${i}`).sort(),
      );
      const before = e.tiptap.state.doc;
      e.commands.insertText("x");
      expect(e.tiptap.state.doc.child(1).eq(before.child(1)), `seed ${seed}`).toBe(true);
      e.destroy();
      el.remove();
    }
  });

  it("over OT: three people fill the same hole and it is filled once", async () => {
    const { editors, down, settle } = await room(
      build.doc(
        table(
          [
            ["a", "b"],
            ["c", "d"],
          ].map((r) => r.map((t) => cell(t))),
        ),
        build.p(),
      ),
      3,
    );
    const [a, b] = editors;
    if (!a || !b) throw new Error("three editors expected");
    const caret = (e: SatrainEditor, words: string): void => {
      e.tiptap.state.doc.descendants((n, pos) => {
        if (n.isTextblock && n.textContent === words) e.selection.set(pos + 1);
      });
    };
    down.add(0);
    down.add(1);
    caret(a, "b");
    a.commands.addColumnAfter();
    caret(b, "d");
    b.commands.addRowAfter();
    down.clear();
    for (let i = 0; i < 40 && rowsOf(a).length < 3; i++) await pass(4);
    for (const i of [0, 1, 2]) down.add(i);
    await pass(4000);
    down.clear();
    await settle();
    await pass(4000);
    await settle();
    for (const e of editors) expect(JSON.stringify(e.getJSON())).toBe(JSON.stringify(a.getJSON()));
    expect(rowsOf(a)).toEqual([
      ["a", "b", ""],
      ["c", "d", ""],
      ["", "", ""],
    ]);
  });
});

describe("EC-TBL-34 · a row or column is moved in a table with merged cells", () => {
  const COMMANDS = ["moveRowUp", "moveRowDown", "moveColumnBefore", "moveColumnAfter"];
  it("nothing throws, every word stays and the table is whole", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rand = seededRandom(seed * 7919);
      const upTo = (n: number): number => 1 + Math.floor(rand() * n);
      const words: string[] = [];
      const rows = Array.from({ length: 1 + upTo(3) }, () =>
        Array.from({ length: 1 + upTo(3) }, () => {
          words.push(`w${words.length}${"x".repeat(upTo(4))}`);
          return cell(words.at(-1) ?? "", { colspan: upTo(2), rowspan: upTo(2) });
        }),
      );
      const e = createEditor({ preset: "blocks", content: build.doc(build.p()) });
      const el = document.createElement("div");
      document.body.append(el);
      e.mount(el);
      const { state, view } = e.tiptap;
      view.dispatch(state.tr.insert(2, state.schema.nodeFromJSON(table(rows)))); // made whole here
      const at = words[Math.floor(rand() * words.length)];
      e.tiptap.state.doc.descendants((n, pos) => {
        if (n.isTextblock && n.textContent === at) e.selection.set(pos + 1);
      });
      const name = COMMANDS[seed % COMMANDS.length] ?? "";
      const about = `seed ${seed}: ${name}`;
      const run = (e.commands as unknown as Record<string, () => boolean>)[name]; // as-ok: by name
      expect(() => run?.(), about).not.toThrow();
      expect(rowsOf(e).flat().filter(Boolean).sort(), about).toEqual([...words].sort());
      const problems = TableMap.get(e.tiptap.state.doc.child(1)).problems ?? [];
      expect(problems, about).toEqual([]);
      e.destroy();
      el.remove();
    }
  });
});

describe("EC-TBL-35 · a row is added or removed beside a wide merged cell", () => {
  const open = (rows: readonly (readonly JSONObject[])[], at: string): SatrainEditor => {
    const e = createEditor({ preset: "blocks", content: build.doc(table(rows), build.p()) });
    const el = document.createElement("div");
    document.body.append(el);
    e.mount(el);
    e.tiptap.state.doc.descendants((n, pos) => {
      if (n.isTextblock && n.textContent === at) e.selection.set(pos + 1);
    });
    return e;
  };
  const whole = (e: SatrainEditor): void =>
    expect(TableMap.get(e.tiptap.state.doc.child(0)).problems ?? []).toEqual([]);

  it("a row added inside it gets a cell in every other column", () => {
    const wide = { colspan: 2, rowspan: 3 };
    const e = open([[cell("a", wide), cell("b")], [cell("c")], [cell("d")]], "c");
    e.commands.addRowAfter();
    expect(rowsOf(e)).toEqual([["a", "b"], ["c"], [""], ["d"]]);
    expect(e.tiptap.state.doc.child(0).child(0).child(0).attrs["rowspan"]).toBe(4);
    whole(e);
    e.destroy();
  });

  it("under a row of headers nothing throws, and only the first row has headers", () => {
    const head = (words: string, attrs: JSONObject = {}): JSONObject => ({
      ...cell(words, attrs),
      type: "tableHeader",
    });
    const wide = { colspan: 2, rowspan: 3 };
    const e = open([[head("a", wide), head("b")], [cell("c")], [cell("d")]], "b");
    e.commands.addRowAfter();
    expect(rowsOf(e)).toEqual([["a", "b"], [""], ["c"], ["d"]]);
    expect(e.tiptap.state.doc.child(0).child(1).child(0).type.name).toBe("tableCell");
    whole(e);
    e.destroy();
  });

  it("a row removed under it keeps the words of a cell that reaches further down", () => {
    const wide = { colspan: 2, rowspan: 2 };
    const e = open(
      [
        [cell("b"), cell("a", wide), cell("e")],
        [cell("x"), cell("long", { rowspan: 2 })],
        [cell("c"), cell("d"), cell("f")],
      ],
      "x",
    );
    e.commands.deleteRow();
    expect(rowsOf(e)).toEqual([
      ["b", "a", "e"],
      ["c", "d", "f", "long"],
    ]);
    whole(e);
    e.destroy();
  });
});
