// @vitest-environment jsdom
import { build, createEditor } from "@satrain/core";
import { describe, expect, it, onTestFinished } from "vitest";
import type { ProsemirrorBinding } from "y-prosemirror";
import * as Y from "yjs";
import { writePage } from "../src/write-page.ts";

type Page = Parameters<typeof writePage>[2];

describe("a page that is written into the shared document", () => {
  it("[EC-SYN-89] a letter that is put in again keeps its marks, also when the line has the same text nodes as before", () => {
    const editor = createEditor({
      preset: "blocks",
      content: build.doc(build.p(build.text("word"), build.text("s", build.marks.bold()))),
    });
    onTestFinished(() => editor.destroy());
    const made = editor.tiptap.state.doc as unknown as Page; // as-ok: the engine's node, typed by the library
    const { type, attrs, content } = made.child(0);
    const pageWith = (textAlign: string | null): Page => {
      const line = type.create({ ...attrs, id: "line00000001", textAlign }, content);
      return made.copy(made.content.replaceChild(0, line));
    };

    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment("page");
    const binding = { mapping: new Map(), isOMark: new Map() } as unknown as ProsemirrorBinding; // as-ok: only these are read
    writePage(doc, fragment, pageWith(null), binding);
    const element = fragment.get(0) as Y.XmlElement; // as-ok: one line was written
    const text = element.get(0) as Y.XmlText; // as-ok: with one text
    const bold = [{ insert: "word" }, { insert: "s", attributes: { bold: {} } }];
    expect(text.toDelta()).toEqual(bold);

    // The same words in the same nodes, in a line that has something else new.
    writePage(doc, fragment, pageWith("center"), binding, undefined, () => {
      text.delete(4, 1);
      text.insert(4, "s", {});
    });
    expect(element.getAttribute("textAlign")).toBe("center");
    expect(text.toDelta()).toEqual(bold);
  });
});
