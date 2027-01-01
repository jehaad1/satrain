import { type BlockId, build } from "@satrain/core";
import { expect, vi } from "vitest";
import * as Y from "yjs";
import { bridge, type Client, client } from "./helpers.ts";

const people: Client[] = [];
/** For editors made without `atOnce`: they go with the others. */
export const joins = (...some: readonly Client[]): void => void people.push(...some);
/** After each test. */
export function allLeave(): void {
  for (const c of people.splice(0)) c.editor.destroy();
  document.body.replaceChildren();
}
export const lines = ({ editor }: Client): string[] => {
  const out: string[] = [];
  editor.tiptap.state.doc.descendants((node) => {
    if (node.isTextblock) out.push(node.textContent);
  });
  return out;
};
export const p = (words: string) => build.p(build.text(words));

/** Two (or more) people do something before they hear of each other. Then they meet. */
export async function atOnce(
  content: readonly string[],
  ...work: readonly ((c: Client) => void)[]
): Promise<readonly Client[]> {
  const all = work.map((_, i) =>
    client(i === 0 ? { seed: { creator: true, content: () => build.doc(...content.map(p)) } } : {}),
  );
  people.push(...all);
  const [first] = all;
  if (!first) throw new Error("nobody");
  for (const { doc } of all.slice(1))
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(first.doc), "remote");
  const net = { partitioned: true };
  const link = bridge(
    all.map((c) => c.doc),
    () => 0.5,
    net,
    false,
  );
  work.forEach((todo, i) => {
    const one = all[i];
    if (one) todo(one);
  });
  await link.drain();
  return all;
}
export const caret = ({ editor }: Client, words: string, by = 0): void =>
  editor.tiptap.state.doc.descendants((node, pos) => {
    if (node.isTextblock && node.textContent.includes(words))
      editor.selection.set(pos + 1 + node.textContent.indexOf(words) + by);
  });
export const enter =
  (before: string, then = "") =>
  (c: Client): void => {
    caret(c, before);
    c.editor.tiptap.commands.splitBlock();
    for (const letter of then)
      c.editor.tiptap.view.dispatch(c.editor.tiptap.state.tr.insertText(letter));
  };
export const type = ({ editor }: Client, words: string): void => {
  for (const letter of words)
    editor.tiptap.view.dispatch(editor.tiptap.state.tr.insertText(letter));
};
export const idOf = ({ editor }: Client, words: string): BlockId => {
  const block = editor.blocks.list().find((b) => b.text === words);
  if (!block) throw new Error(`no block says "${words}"`);
  return block.id;
};
export const settled = (all: readonly Client[], check: (now: string[]) => void): Promise<void> =>
  vi.waitFor(
    () => {
      for (const c of all) {
        expect(lines(c)).toEqual(lines(all[0] as Client));
        expect(JSON.stringify(c.editor.getJSON())).toBe(
          JSON.stringify((all[0] as Client).editor.getJSON()),
        );
      }
      check(lines(all[0] as Client));
    },
    { timeout: 4000 },
  );
