// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { build, createEditor, type SatrainEditor } from "../src/index.ts";

let editor: SatrainEditor | null = null;
afterEach(() => {
  editor?.destroy();
  document.body.replaceChildren();
});

it("EC-NST-39 a press in the words of a card is for the words, one beside them can drag the card (Firefox)", () => {
  const card = build.node("island", { doc: build.doc(build.p()), preset: "comment" } as never);
  editor = createEditor({ preset: "blocks", content: build.doc(card) });
  editor.mount(document.body.appendChild(document.createElement("div")));
  const block = editor.tiptap.view.dom.querySelector<HTMLElement>(".satrain-island");
  const host = block?.querySelector(".satrain-island__host");
  if (!block || !host) throw new Error("no card");
  const words = document.createElement("p");
  const text = document.createElement("div");
  text.setAttribute("contenteditable", "true");
  text.append(words);
  host.append(text);
  const press = (at: Element): boolean => {
    at.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    return block.draggable;
  };
  expect(press(host)).toBe(true);
  expect(press(words)).toBe(false);
  expect(press(host)).toBe(true);
});
