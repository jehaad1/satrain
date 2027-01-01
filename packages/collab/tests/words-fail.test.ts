// @vitest-environment jsdom
import { build } from "@satrain/core";
import { expect, it, vi } from "vitest";
import * as Y from "yjs";
import { client } from "./helpers.ts";

let isBroken = false;
vi.mock("../src/words/late.ts", async (load) => {
  const real = await load<typeof import("../src/words/late.ts")>();
  return {
    ...real,
    createLate: (...all: Parameters<typeof real.createLate>) => {
      const late = real.createLate(...all);
      return {
        ...late,
        arrive: (tr: Y.Transaction) => {
          if (isBroken) throw new Error("words");
          late.arrive(tr);
        },
      };
    },
  };
});

it("EC-SYN-88: bringing words back fails: it is reported, and the change is on the page all the same", () => {
  const seed = { creator: true, content: () => build.doc(build.p(build.text("one"))) };
  const errors: unknown[] = [];
  const anna = client({ seed });
  const omar = client({ onError: (error) => errors.push(error) });
  Y.applyUpdate(omar.doc, Y.encodeStateAsUpdate(anna.doc));
  expect(omar.editor.getText()).toBe("one");
  anna.editor.tiptap.view.dispatch(anna.editor.tiptap.state.tr.insertText("two ", 1));
  isBroken = true;
  Y.applyUpdate(omar.doc, Y.encodeStateAsUpdate(anna.doc));
  isBroken = false;
  expect(errors).toEqual([new Error("words")]);
  expect(omar.editor.getText()).toBe("two one");
  expect(omar.editor.getJSON()).toEqual(anna.editor.getJSON());
});
