import { build, type JSONObject, type SatrainEditor } from "@satrain/core";
import fc from "fast-check";
import { afterEach, expect, vi } from "vitest";
import { sleep } from "./helpers.ts";
import { world } from "./rooms.ts";

let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const { doc, h, p, text, tasks } = build;

const page = (): JSONObject =>
  doc(
    h(1, text("Plan")),
    p(text("first line of words")),
    tasks([false, text("task one")], [false, text("task two")], [false, text("task three")]),
    p(text("second line of words")),
    p(text("third line of words")),
  );

export interface Op {
  readonly who: number;
  readonly kind: "type" | "split" | "join" | "move" | "convert" | "cut" | "back" | "wait" | "leave";
  readonly at: number;
  readonly to: number;
}
export const op: fc.Arbitrary<Op> = fc.record({
  who: fc.nat({ max: 2 }),
  kind: fc.constantFrom<Op["kind"]>(
    "type",
    "type",
    "type",
    "move",
    "move",
    "split",
    "join",
    "convert",
    "cut",
    "back",
    "wait",
  ),
  at: fc.nat({ max: 60 }),
  to: fc.nat({ max: 60 }),
});

/** Nobody deletes a letter here. So every letter that was written is there at the end. */
export async function nothingIsLost(ops: readonly Op[]): Promise<void> {
  w = world({ lag: () => 0 });
  const names = ["ada", "bob", "cem"];
  const joined = names.map((n, i) => w.join(n, i === 0 ? { content: page() } : {}));
  const people = joined.map((j) => j.editor);
  const left = new Set<number>();
  const here = (): SatrainEditor[] => people.filter((_, i) => !left.has(i));
  try {
    await vi.waitFor(
      () => {
        for (const e of people) expect(e.getText()).toContain("third");
      },
      { timeout: 4000 },
    );
    let letter = 0x4e00;
    const written: string[] = [];
    for (const { who, kind, at, to } of ops) {
      if (left.has(who)) continue;
      const e = people[who] as SatrainEditor; // as-ok: three people
      const name = names[who] ?? "";
      const lines = e.blocks
        .list()
        .filter((b) => b.text !== "" && b.type !== "taskList" && b.type !== "taskItem");
      const [line, other] = [lines[at % lines.length], lines[to % lines.length]];
      if (!line || !other) continue;
      const caret = (offset: number): void =>
        e.tiptap.state.doc.descendants((n, pos) => {
          if (n.attrs["id"] === line.id)
            e.selection.set(pos + 1 + Math.min(offset, n.content.size));
        });
      if (kind === "type") {
        caret(to);
        for (let i = 0; i < 3; i++) {
          const c = String.fromCodePoint(letter++);
          written.push(c);
          e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(c));
        }
      } else if (kind === "split") {
        caret(to);
        e.tiptap.commands.splitBlock();
      } else if (kind === "join") {
        caret(0);
        e.tiptap.commands.joinBackward();
      } else if (kind === "move" && line.id !== other.id)
        e.blocks.move(line.id, { before: other.id });
      else if (kind === "convert") {
        caret(0);
        e.commands.setHeading({ level: 2 });
      } else if (kind === "cut") w.cut(name);
      else if (kind === "back") w.back(name);
      else if (kind === "wait") await sleep(15);
      else if (kind === "leave" && left.size < 2) {
        // Only once the server has everything they wrote: what never left a device is not here.
        w.back(name);
        await sleep(30);
        await joined[who]?.sync.flush();
        left.add(who);
        e.destroy();
      }
    }
    for (const n of names) w.back(n);
    await vi.waitFor(
      () => {
        const all = here().map((e) => JSON.stringify(e.getJSON()));
        expect(new Set(all).size).toBe(1);
        const shown = here()[0]?.getText() ?? "";
        for (const c of written) expect(shown).toContain(c);
        for (const c of written) expect(shown.split(c), `${c} in ${shown}`).toHaveLength(2);
      },
      { timeout: 4000, interval: 20 },
    );
  } finally {
    await w.end();
  }
}
