// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type SatrainEditor } from "../src/index.ts";
import { TextSelection } from "../src/kernel/index.ts";
import { CellSelection, tableEditingKey } from "../src/kernel/tables.ts";

let editor: SatrainEditor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

/** An editor with two cells selected by a drag that has just been let go, and what a late report of the browser gives. */
function released() {
  const cell = (text: string) => build.node("tableCell", {}, build.p(build.text(text)));
  editor = createEditor({
    preset: "blocks",
    content: build.doc(build.node("table", {}, build.node("tableRow", {}, cell("a"), cell("b")))),
  });
  const host = document.body.appendChild(document.createElement("div"));
  editor.mount(host);
  const { view } = editor.tiptap;
  const at: number[] = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === "tableCell") at.push(pos);
  });
  const [a = 0, b = 0] = at;
  const { doc, tr } = view.state;
  view.dispatch(tr.setSelection(CellSelection.create(doc, a, b)).setMeta(tableEditingKey, a));
  view.dispatch(view.state.tr.setMeta(tableEditingKey, -1)); // what the tables plugin does on mouseup
  const caret = view.state.doc.resolve(b + 2);
  const report = () =>
    view.someProp("createSelectionBetween", (f) => f(view, caret, caret)) ?? null;
  return { view, report };
}

describe("EC-TBL-05 cells selected by a quick drag", () => {
  it("stay selected when the browser reports its own caret after the button is let go (Safari)", () => {
    const { view, report } = released();
    expect(report()).toBe(view.state.selection);
    expect(view.state.selection).toBeInstanceOf(CellSelection);
  });

  it.each(["mousedown", "keydown", "touchstart"])("give way to the next %s", (type) => {
    const { view, report } = released();
    document.elementFromPoint = () => null; // jsdom has no layout; ProseMirror asks for the place of a press
    view.dom.dispatchEvent(new Event(type, { bubbles: true }));
    expect(report()).toBeNull();
  });
});

describe("EC-TBL-51 a press on cells that are chosen starts a new choice (Firefox drags their text instead)", () => {
  const drag = (from: Element): { event: Event; heard: boolean } => {
    let heard = false;
    const hear = (): void => {
      heard = true;
    };
    document.addEventListener("dragstart", hear);
    const event = new Event("dragstart", { bubbles: true, cancelable: true });
    from.dispatchEvent(event);
    document.removeEventListener("dragstart", hear);
    return { event, heard };
  };

  it("the drag of the browser does not start, and the tables plugin does not hear of it", () => {
    const { view } = released();
    const words = view.dom.querySelector("td p");
    if (!words) throw new Error("no cell");
    const { event, heard } = drag(words);
    expect(event.defaultPrevented).toBe(true);
    expect(heard).toBe(false);
    expect(view.state.selection).toBeInstanceOf(CellSelection);
  });

  it("words that are selected in the usual way can still be dragged", () => {
    const { view } = released();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 4, 5)));
    const words = view.dom.querySelector("td p");
    if (!words) throw new Error("no cell");
    expect(drag(words).heard).toBe(true);
  });
});
