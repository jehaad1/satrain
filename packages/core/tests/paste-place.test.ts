// @vitest-environment jsdom
import { outline } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { copySlice, sliceText } from "../src/paste/copy.ts";

const p = (text = ""): JSONObject => (text ? build.p(build.text(text)) : build.p());
const node = (type: string, ...content: JSONObject[]): JSONObject => ({ type, content });
const li = (...content: JSONObject[]) => node("listItem", ...content);
const ul = (...items: JSONObject[]) => node("bulletList", ...items);
const tl = (...items: JSONObject[]) => node("taskList", ...items);
const task = (checked: boolean, ...content: JSONObject[]): JSONObject => ({
  type: "taskItem",
  attrs: { checked },
  content,
});
const cell = (text: string) => node("tableCell", p(text));
const table = (...rows: string[][]) =>
  node("table", ...rows.map((r) => node("tableRow", ...r.map(cell))));
const toggle = (title: string, ...body: JSONObject[]) =>
  node("toggle", node("toggleSummary", build.text(title)), node("toggleContent", ...body));

const open: SatrainEditor[] = [];
function mk(...blocks: JSONObject[]): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  e.mount(el);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

/** Take the `|` out of the document and put the caret there (`||` holds the ends of a selection). */
function at(e: SatrainEditor): void {
  const marks: number[] = [];
  e.tiptap.state.doc.descendants((n, pos) => {
    if (n.isText) for (const m of (n.text ?? "").matchAll(/\|/g)) marks.push(pos + m.index);
  });
  const [from = 0, to = from + 1] = marks;
  const { tr } = e.tiptap.state;
  if (marks.length > 1) tr.delete(to, to + 1);
  tr.delete(from, from + 1);
  e.tiptap.view.dispatch(tr.setMeta("addToHistory", false));
  e.selection.set(from, marks.length > 1 ? to - 1 : from);
}

/** What the caret stands after, in its line. */
const caretAfter = (e: SatrainEditor): string => {
  const { $from } = e.tiptap.state.selection;
  return $from.parent.textContent.slice(0, $from.parentOffset);
};

/** Copy the whole blocks (or, `inside`, the text from the first to the last letter) and paste them at the `|`. */
function carry(what: JSONObject[], into: JSONObject[], inside = false): SatrainEditor {
  const from = mk(...what);
  const { doc } = from.tiptap.state;
  let first = -1;
  let last = 0;
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return;
    if (first < 0) first = pos + 1;
    last = pos + 1 + n.content.size;
  });
  const slice = inside ? doc.slice(first, last, true) : doc.slice(0, doc.content.size);
  const e = mk(...into);
  at(e);
  const was = outline(e);
  const satrain = JSON.stringify({
    format: "satrain-slice",
    version: 1,
    source: "another",
    cut: false,
    slice: slice.toJSON(),
  });
  e.clipboard.paste({ satrain, text: doc.textBetween(0, doc.content.size, "\n\n") });
  const now = outline(e);
  e.commands.undo();
  expect(outline(e), "one undo takes it back").toBe(was);
  e.commands.redo();
  expect(outline(e)).toBe(now);
  return e;
}

const lines = [p("one"), p("two")];

describe("pasting into a table cell", () => {
  const grid = () => table(["a", "|"], ["c", "d"]);

  it("EC-PST-25 a table pasted in a cell fills the cells from there on and never cuts the table in two", () => {
    const e = carry([table(["1", "2"], ["3", "4"])], [grid(), p("z")]);
    expect(outline(e)).toBe(outline(mk(table(["a", "1", "2"], ["c", "3", "4"]), p("z"))));
  });

  it("EC-PST-25 cells copied in a spreadsheet do the same", () => {
    const e = mk(table(["|", "b"], ["c", "d"]), p("z"));
    at(e);
    e.clipboard.paste({ text: "1\t2\n3\t4" });
    expect(outline(e)).toBe(outline(mk(table(["1", "2"], ["3", "4"]), p("z"))));
  });

  /** The cells from the one with `first` to the one with `last`, selected. */
  const pick = (e: SatrainEditor, first: string, last: string): void => {
    const pos: Record<string, number> = {};
    e.tiptap.state.doc.descendants((n, at) => {
      if (/^table(Cell|Header)$/.test(n.type.name)) pos[n.textContent] = at;
    });
    e.commands.setCellSelection({ anchorCell: pos[first] ?? -1, headCell: pos[last] ?? -1 });
  };
  const tsv = (e: SatrainEditor, text: string): void => {
    const was = outline(e);
    e.clipboard.paste({ text });
    const now = outline(e);
    e.commands.undo();
    expect(outline(e), "one undo takes it back").toBe(was);
    e.commands.redo();
    expect(outline(e)).toBe(now);
  };
  const abc = () => mk(table(["a", "b", "c"], ["d", "e", "f"], ["g", "h", "i"]));

  it("EC-PST-25 with several cells selected no other cell is written to, however large the copy", () => {
    const e = abc();
    pick(e, "b", "c");
    tsv(e, "1\t2\t3\n4\t5\t6");
    expect(outline(e)).toBe(outline(mk(table(["a", "1", "2"], ["d", "e", "f"], ["g", "h", "i"]))));
  });

  it("EC-PST-25 from one selected cell on it goes as far as it is large", () => {
    const e = abc();
    pick(e, "b", "b");
    tsv(e, "1\t2\n3\t4");
    expect(outline(e)).toBe(outline(mk(table(["a", "1", "2"], ["d", "3", "4"], ["g", "h", "i"]))));
  });

  it("EC-PST-25 selected cells are filled again and again with what was copied, and no others", () => {
    const e = abc();
    pick(e, "a", "f");
    tsv(e, "1\t2");
    expect(outline(e)).toBe(outline(mk(table(["1", "2", "1"], ["1", "2", "1"], ["g", "h", "i"]))));
  });

  it("EC-PST-25 so are they with words", () => {
    const e = abc();
    pick(e, "b", "f");
    tsv(e, "new");
    expect(outline(e)).toBe(
      outline(mk(table(["a", "new", "new"], ["d", "new", "new"], ["g", "h", "i"]))),
    );
  });

  it("EC-PST-25 EC-CPY-05 some cells copied out of a table arrive as those cells", () => {
    const from = abc();
    pick(from, "a", "e");
    const copied = copySlice(from.tiptap.state, "none");
    if (!copied) throw new Error("nothing copied");
    expect(sliceText(copied), "EC-CPY-05").toBe("a\tb\nd\te");
    const slice = copied.toJSON();
    const satrain = JSON.stringify({
      format: "satrain-slice",
      version: 1,
      source: "x",
      cut: false,
      slice,
    });
    const e = mk(table(["1", "2"], ["3", "|"]), p("z"));
    at(e);
    e.clipboard.paste({ satrain, text: "a\tb\nd\te" });
    expect(outline(e)).toBe(
      outline(mk(table(["1", "2", ""], ["3", "a", "b"], ["", "d", "e"]), p("z"))),
    );
    const page = mk(p("|"), p("z"));
    at(page);
    page.clipboard.paste({ satrain, text: "" });
    expect(outline(page)).toBe(outline(mk(table(["a", "b"], ["d", "e"]), p("z"))));
    const ids: unknown[] = [];
    e.tiptap.state.doc.descendants((n) => void (n.attrs["id"] && ids.push(n.attrs["id"])));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("EC-PST-25 a larger copy grows the table to the end and down", () => {
    const e = mk(table(["a", "b"], ["c", "|"]), p("z"));
    at(e);
    tsv(e, "1\t2\n3\t4");
    expect(outline(e)).toBe(
      outline(mk(table(["a", "b", ""], ["c", "1", "2"], ["", "3", "4"]), p("z"))),
    );
  });

  for (const [where, before] of [
    ["the first thing of the page", []],
    ["under other lines", [p("before"), p("more words")]],
  ] as const)
    it(`EC-PST-25 a paste that ends or begins in the middle of a merged cell cuts it there, in a table that is ${where}`, () => {
      const tall = (text: string): JSONObject => ({ ...cell(text), attrs: { rowspan: 2 } });
      const row = (...cells: JSONObject[]) => node("tableRow", ...cells);
      const page = (a: string, d: string) => [
        ...before,
        node(
          "table",
          row(cell(a), tall("B"), cell("c")),
          row(tall(d), cell("f")),
          row(cell("h"), cell("i")),
        ),
        p("under it"),
      ];
      /** Each cell with the rows it goes over, and what is around the table. */
      const shape = (e: SatrainEditor): string => {
        const out: string[] = [];
        e.tiptap.state.doc.descendants((n) => {
          if (n.type.name === "tableRow") out.push("/");
          if (n.isTextblock) out.push(n.textContent || "_");
          if (n.attrs["rowspan"] > 1) out.push(`${n.attrs["rowspan"]}:`);
        });
        return out.join(" ").replaceAll(": ", ":");
      };
      const [first, last] = [before.length ? "before more words / " : "/ ", " under it"];
      // It ends in the middle of B.
      expect(shape(carry([table(["1", "2"])], page("|a", "D")))).toBe(
        `${first}1 2 c / 2:D _ f / h i${last}`,
      );
      // It begins in the middle of B and ends in the middle of D.
      expect(shape(carry([table(["1", "2"])], page("a", "|D")))).toBe(
        `${first}a B c / 1 2 f / _ h i${last}`,
      );
    });

  it("EC-PST-25 the cells of a header row stay header cells", () => {
    const head = (text: string) => node("tableHeader", p(text));
    const e = mk(
      node("table", node("tableRow", head("|"), head("b")), node("tableRow", cell("c"), cell("d"))),
    );
    at(e);
    tsv(e, "1\t2\n3\t4");
    const row = (...cells: JSONObject[]) => node("tableRow", ...cells);
    expect(outline(e)).toBe(
      outline(mk(node("table", row(head("1"), head("2")), row(cell("3"), cell("4"))))),
    );
  });

  it("EC-PST-25 one copied cell is its words: they go in at the caret, in a cell and in a line", () => {
    const html = "<table><tr><td>new</td></tr></table>";
    const inCell = mk(table(["on|off", "b"]));
    at(inCell);
    inCell.clipboard.paste({ html });
    expect(outline(inCell)).toBe(outline(mk(table(["onnewoff", "b"]))));
    const inLine = mk(p("on|off"));
    at(inLine);
    inLine.clipboard.paste({ html });
    expect(outline(inLine)).toBe(outline(mk(p("onnewoff"))));
    const whole = carry([table(["new"])], [p("on|"), p("z")]);
    expect(outline(whole)).toBe(outline(mk(p("on"), table(["new"]), p("z"))));
  });

  it("EC-PST-25 a toggle, which a cell cannot hold, arrives as its lines", () => {
    const e = carry([toggle("title", p("body"))], [grid(), p("z")]);
    const text = e.getText();
    expect(outline(e).split("table[")).toHaveLength(2);
    expect(text).toContain("title");
    expect(text).toContain("body");
  });
});

describe("pasting into a list", () => {
  const same = (e: SatrainEditor, ...blocks: JSONObject[]) =>
    expect(outline(e)).toBe(outline(mk(...blocks)));

  it("EC-PST-26 a block pasted in an empty item takes the place of the item and parts the list", () => {
    const e = carry([table(["1", "2"])], [ul(li(p("a")), li(p("|")), li(p("z")))]);
    same(e, ul(li(p("a"))), table(["1", "2"]), ul(li(p("z"))));
  });

  it("EC-PST-26 a block pasted in the middle of an item stands under its first words", () => {
    const e = carry([table(["1", "2"])], [ul(li(p("on|off")), li(p("z")))]);
    same(e, ul(li(p("on"), table(["1", "2"]), p("off")), li(p("z"))));
  });

  it("EC-PST-26 a divider pasted in an item parts the list", () => {
    const e = carry([{ type: "divider" }], [ul(li(p("on|off")), li(p("z")))]);
    same(e, ul(li(p("on"))), { type: "divider" }, ul(li(p("off")), li(p("z"))));
  });

  it("EC-PST-27 lines pasted in an item are items, and the caret is after the last one", () => {
    const e = carry(lines, [tl(task(true, p("on|off")), task(false, p("z")))], true);
    same(e, tl(task(true, p("onone")), task(false, p("twooff")), task(false, p("z"))));
    expect(caretAfter(e)).toBe("two");
  });

  it("EC-PST-27 whole copied paragraphs are items too, and code in an empty item stays code", () => {
    const e = carry(lines, [ul(li(p("on|off")), li(p("z")))]);
    same(e, ul(li(p("on")), li(p("one")), li(p("two")), li(p("off")), li(p("z"))));
    expect(caretAfter(e)).toBe("two");
    const code = { type: "codeBlock", content: [build.text("x")] };
    same(carry([code], [ul(li(p("a")), li(p("|")))]), ul(li(p("a"))), code);
  });

  it("EC-PST-27 so are the lines of plain text", () => {
    const e = mk(ul(li(p("|")), li(p("z"))));
    at(e);
    e.clipboard.paste({ text: "one\ntwo\nthree" });
    same(e, ul(li(p("one")), li(p("two")), li(p("three")), li(p("z"))));
    expect(caretAfter(e)).toBe("three");
  });

  it("EC-PST-28 a copied item pasted at an item stands beside it, not under it", () => {
    const e = carry([tl(task(true, p("new")))], [tl(task(false, p("one|")), task(false, p("z")))]);
    same(e, tl(task(false, p("one")), task(true, p("new")), task(false, p("z"))));
    expect(caretAfter(e)).toBe("new");
  });

  it("EC-PST-28 items of another kind keep their kind and their checked state", () => {
    const tasks = tl(task(true, p("one")), task(false, p("two")));
    const e = carry([tasks], [ul(li(p("a")), li(p("|")), li(p("z")))], true);
    same(e, ul(li(p("a"))), tasks, ul(li(p("z"))));
  });

  it("EC-PST-28 however many lists are pasted, the page is changed in the same few steps", () => {
    const steps = (count: number, into: JSONObject): number => {
      const e = mk(into);
      at(e);
      let used = 0;
      e.tiptap.on("transaction", ({ transaction }) => {
        if (transaction.getMeta("paste")) used = transaction.steps.length;
      });
      e.clipboard.paste({ html: "<ul><li>x</li></ul><p>y</p><ul><li>x</li></ul>".repeat(count) });
      return used;
    };
    for (const into of [p("on|off"), ul(li(p("on|off"))), table(["on|off"])]) {
      expect(steps(3, into)).toBeGreaterThan(0);
      expect(steps(300, into)).toBe(steps(3, into));
    }
  });

  it("EC-PST-28 at the end of a line in a quote or on the page too", () => {
    const list = ul(li(p("one"), ul(li(p("kid")))), li(p("two")));
    const rest = [p("onone"), ul(li(p("kid")), li(p("two")))];
    const quote = (...content: JSONObject[]) => node("blockquote", ...content);
    same(carry([list], [quote(p("on|")), p("z")], true), quote(...rest), p("z"));
    same(carry([list], [p("on|"), p("z")], true), ...rest, p("z"));
    same(carry([list], [p("on|")], true), ...rest);
  });

  it("EC-PST-28 a pasted list goes on with the lists above and below it", () => {
    const e = carry([ul(li(p("new")))], [ul(li(p("a"))), p("|"), ul(li(p("z")))]);
    same(e, ul(li(p("a")), li(p("new")), li(p("z"))));
  });

  it("EC-PST-28 a list pasted into a line goes on with it, and its two parts are one list", () => {
    const list = ul(li(p("one"), ul(li(p("kid")))), li(p("two")));
    const e = carry([list], [p("on|off")], true);
    same(e, p("onone"), ul(li(p("kid")), li(p("twooff"))));
  });
});

describe("pasting into other blocks", () => {
  it("EC-PST-29 the lines of a callout pasted in a callout do not make a callout inside it", () => {
    const e = carry([build.callout("tip", ...lines)], [build.callout("tip", p("|")), p("z")], true);
    expect(outline(e)).toBe(outline(mk(build.callout("tip", ...lines), p("z"))));
  });

  it("EC-PST-29 after a pasted callout the caret is at the end of its words", () => {
    const e = carry([build.callout("tip", ...lines)], [p("on|"), p("z")]);
    expect(caretAfter(e)).toBe("two");
  });

  it("EC-PST-29 after whole pasted paragraphs too", () => {
    const e = carry(lines, [p("on|off")]);
    expect(outline(e)).toBe(outline(mk(p("on"), ...lines, p("off"))));
    expect(caretAfter(e)).toBe("two");
  });

  it("EC-PST-30 blocks pasted into code are its lines, without blank ones between", () => {
    const e = carry(lines, [{ type: "codeBlock", content: [build.text("on|off")] }], true);
    expect(e.getText()).toBe("onone\ntwooff");
  });

  it("EC-PST-30 a divider pasted into code leaves the code whole", () => {
    const code = { type: "codeBlock", content: [build.text("on|off")] };
    const e = mk(code);
    at(e);
    const slice = { content: [{ type: "divider" }] };
    e.clipboard.paste({
      satrain: JSON.stringify({
        format: "satrain-slice",
        version: 1,
        source: "another",
        cut: false,
        slice,
      }),
    });
    expect(e.getText()).toBe("onoff");
  });

  it("EC-PST-31 what is selected gives way to the paste, in one step", () => {
    const e = carry([tl(task(true, p("new")))], [ul(li(p("a")), li(p("|gone|")), li(p("z")))]);
    expect(outline(e)).toBe(outline(mk(ul(li(p("a"))), tl(task(true, p("new"))), ul(li(p("z"))))));
  });
});

describe("every block into every place", () => {
  const w = (n: number) => `word${n}`;
  const code = (text: string): JSONObject => ({
    type: "codeBlock",
    content: [build.text(text)],
  });
  const sources: Record<string, JSONObject[]> = {
    lines: [p(w(1)), p(w(2))],
    heading: [build.h(2, build.text(w(1))), p(w(2))],
    bullets: [ul(li(p(w(1)), ul(li(p(w(2))))), li(p(w(3))))],
    tasks: [tl(task(true, p(w(1))), task(false, p(w(2)), ul(li(p(w(3))))))],
    table: [table([w(1), w(2)], [w(3), w(4)])],
    callout: [build.callout("tip", p(w(1)), ul(li(p(w(2)))))],
    quote: [node("blockquote", p(w(1)), p(w(2)))],
    toggle: [toggle(w(1), p(w(2)), table([w(3), w(4)]))],
    code: [code(w(1)), p(w(2))],
    mixed: [p(w(1)), { type: "divider" }, ul(li(p(w(2)))), table([w(3)]), p(w(4))],
    divider: [{ type: "divider" }],
  };
  const places: Record<string, JSONObject[]> = {
    "an empty line": [p("|"), p("z")],
    "a line": [p("on|off")],
    "a heading": [build.h(1, build.text("on|off"))],
    "an empty item": [ul(li(p("|")))],
    "an item with a kid": [tl(task(true, p("on|off"), ul(li(p("kid")))), task(false, p("z")))],
    "a second line of an item": [ul(li(p("a"), p("on|off")), li(p("z")))],
    "a nested item": [ul(li(p("a"), ul(li(p("|")), li(p("z")))))],
    "a callout": [build.callout("tip", p("on|off"))],
    "a quote": [node("blockquote", ul(li(p("on|off"))))],
    "a title": [toggle("on|off", p("in"))],
    "a toggle": [toggle("t", p("|"))],
    "a cell": [table(["a", "|"], ["c", "d"])],
    "an item in a cell": [node("table", node("tableRow", node("tableCell", ul(li(p("on|off"))))))],
    code: [code("on|off")],
    "a selection over blocks": [p("a|"), ul(li(p("b"))), p("|c")],
  };
  for (const [name, into] of Object.entries(places))
    it(`EC-PST-32 into ${name}: nothing is lost, the page stays whole, one undo`, () => {
      for (const [kind, what] of Object.entries(sources))
        for (const inside of kind === "divider" ? [false] : [false, true]) {
          const e = carry(what, into, inside);
          const label = `${kind}${inside ? ", its text" : ""}: ${outline(e)}`;
          expect(() => e.tiptap.state.doc.check(), label).not.toThrow();
          for (const [word] of JSON.stringify(what).matchAll(/word\d/g))
            expect(e.getText(), label).toContain(word);
          expect(outline(e).split(/\b(?:ul|tl)\[\]/), label).toHaveLength(1);
        }
    });
});
