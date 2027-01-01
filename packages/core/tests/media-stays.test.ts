// @vitest-environment jsdom
import { type as typeKeys } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { BlockRangeSelection, NodeSelection } from "../src/kernel/index.ts";
import { type TurnTarget, turnBlocks } from "../src/placement/turn.ts";

const src = "https://example.com/a";
const ONE = build.p(build.text("one"));
const THREE = build.p(build.text("three"));
const CAPTION = [{ type: "text", text: "A caption" }];
const MEDIA: Readonly<Record<string, JSONObject>> = {
  image: { type: "image", attrs: { src, alt: "Mountains" }, content: CAPTION },
  "image without words": { type: "image", attrs: { src } },
  video: { type: "video", attrs: { src }, content: CAPTION },
  audio: { type: "audio", attrs: { src }, content: CAPTION },
  file: { type: "file", attrs: { src, name: "a.pdf" } },
  embed: {
    type: "embed",
    attrs: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", provider: "youtube" },
    content: CAPTION,
  },
  bookmark: { type: "bookmark", attrs: { url: src, title: "A page" } },
};
const TARGETS: readonly TurnTarget[] = [
  { type: "paragraph" },
  { type: "heading", attrs: { level: 2 } },
  { type: "codeBlock" },
  { type: "bulletList" },
  { type: "orderedList" },
  { type: "taskList" },
  { type: "toggle" },
  { type: "blockquote" },
  { type: "callout" },
];
const COMMANDS: readonly (readonly [string, ...unknown[]])[] = [
  ["setParagraph"],
  ["setHeading", { level: 2 }],
  ["toggleHeading", { level: 2 }],
  ["setCodeBlock"],
  ["toggleCodeBlock"],
  ["toggleBulletList"],
  ["toggleOrderedList"],
  ["toggleTaskList"],
  ["toggleBlockquote"],
  ["setCallout"],
  ["toggleCallout"],
  ["insertToggle"],
  ["setDivider"],
  ["clearFormatting"],
  ["unsetAllMarks"],
];

let editor: SatrainEditor | undefined;
afterEach(() => {
  editor?.destroy();
  editor = undefined;
  document.body.replaceChildren();
});
function mk(...blocks: JSONObject[]): SatrainEditor {
  editor = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  editor.mount(document.body.appendChild(document.createElement("div")));
  return editor;
}
/** Every media block of the page, with all it knows but its id. */
function media(e: SatrainEditor): unknown[] {
  const out: unknown[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (!(n.type.name in MEDIA)) return true;
    const { id: _, ...attrs } = n.attrs;
    out.push([n.type.name, attrs, n.textContent]);
    return false;
  });
  return out;
}
const letters = (e: SatrainEditor): string => e.tiptap.state.doc.textContent.replace(/\s/g, "");

describe.each(Object.entries(MEDIA))("EC-MED-59 %s stays what it is", (_name, block) => {
  it.each(TARGETS)("turned into $type, alone and between two lines", (target) => {
    for (const around of [false, true]) {
      const e = mk(...(around ? [ONE, block, THREE] : [block]));
      const [before, words] = [media(e), letters(e)];
      expect(before).toHaveLength(1);
      const { state } = e.tiptap;
      const tr = turnBlocks(state, { from: 0, to: state.doc.content.size }, target);
      if (tr) e.tiptap.view.dispatch(tr);
      e.tiptap.state.doc.check();
      expect(media(e)).toEqual(before);
      expect(letters(e)).toBe(words);
      e.destroy();
    }
  });

  it.each(COMMANDS)("%s, wherever the selection is", (name, ...args) => {
    for (const where of ["node", "caption", "all", "blocks"] as const) {
      const e = mk(ONE, block, THREE);
      const [before, words] = [media(e), letters(e)];
      const { state, view } = e.tiptap;
      if (where === "all") e.tiptap.commands.selectAll();
      else if (where === "node")
        view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, 5)));
      else if (where === "blocks")
        view.dispatch(
          state.tr.setSelection(
            new BlockRangeSelection(
              state.doc.resolve(0),
              state.doc.resolve(state.doc.content.size),
            ),
          ),
        );
      else if (state.doc.nodeAt(5)?.isTextblock) e.tiptap.commands.setTextSelection(6);
      else continue;
      (e.commands as unknown as Record<string, ((...a: unknown[]) => boolean) | undefined>)[
        String(name)
      ]?.(...args);
      e.tiptap.state.doc.check();
      expect(media(e), where).toEqual(before);
      expect(letters(e), where).toBe(words);
      e.destroy();
    }
  });

  it.each(["# ", "- ", "1. ", "[] ", "> ", "``` ", "--- ", "$$ ", ">> "])(
    "%j typed at the beginning of its caption",
    (keys) => {
      const e = mk(ONE, block, THREE);
      if (!e.tiptap.state.doc.nodeAt(5)?.isTextblock) return;
      e.tiptap.commands.setTextSelection(6);
      typeKeys(e, keys);
      e.tiptap.state.doc.check();
      expect(e.tiptap.state.doc.child(1).type.name).toBe(block["type"]);
      expect(e.tiptap.state.doc.childCount).toBe(3);
    },
  );
});
