// @vitest-environment jsdom
import { build } from "@satrain/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { client } from "./helpers.ts";
import { lines, p } from "./together.ts";

/** Everybody who listens to this document or to something in it. */
function listeners(doc: Y.Doc): number {
  const own = [...doc._observers.values()].reduce((n, some) => n + some.size, 0);
  const types = [...doc.share.values()].reduce(
    (n, { _eH, _dEH }) => n + _eH.l.length + _dEH.l.length,
    0,
  );
  return own + types;
}

describe("EC-MEM-01 · editors of a shared page come and go", () => {
  it("a hundred of them leave nobody listening to the page, and the words are there", () => {
    const doc = new Y.Doc();
    const first = client({ doc, seed: { creator: true, content: () => build.doc(p("word")) } });
    first.editor.destroy();
    const before = listeners(doc);
    for (let i = 0; i < 100; i++) {
      const { editor } = client({ doc });
      editor.selection.set(1);
      editor.tiptap.commands.insertContent("a");
      if (i % 10 === 0) editor.commands.undo();
      editor.destroy();
    }
    expect(listeners(doc)).toBe(before);
    const last = client({ doc });
    expect(lines(last)).toEqual([`${"a".repeat(90)}word`]);
    last.editor.destroy();
    document.body.replaceChildren();
  });
});
