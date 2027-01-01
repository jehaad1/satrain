import fc from "fast-check";
import { expect } from "vitest";
import { build, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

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
  kind: fc.oneof(
    { weight: 3, arbitrary: fc.constant<Op["kind"]>("type") },
    { weight: 2, arbitrary: fc.constant<Op["kind"]>("move") },
    {
      weight: 7,
      arbitrary: fc.constantFrom<Op["kind"]>(
        "split",
        "join",
        "convert",
        "cut",
        "back",
        "wait",
        "leave",
      ),
    },
  ),
  at: fc.nat({ max: 60 }),
  to: fc.nat({ max: 60 }),
});

/** Nobody deletes a letter here. So every letter that was written is there at the end, once. */
export async function nothingIsLost(ops: readonly Op[]): Promise<void> {
  const { editors, down, settle, close } = await room(page(), 3);
  const left = new Set<number>();
  let letter = 0x4e00;
  const written: string[] = [];
  for (const { who, kind, at, to } of ops) {
    const e = editors[who] as SatrainEditor; // as-ok: three people
    if (left.has(who)) continue;
    const lines = e.blocks
      .list()
      .filter((b) => b.text !== "" && b.type !== "taskList" && b.type !== "taskItem");
    const [line, other] = [lines[at % lines.length], lines[to % lines.length]];
    if (!line || !other) continue;
    const caret = (offset: number): void =>
      e.tiptap.state.doc.descendants((n, pos) => {
        if (n.attrs["id"] === line.id) e.selection.set(pos + 1 + Math.min(offset, n.content.size));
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
    } else if (kind === "cut") down.add(who);
    else if (kind === "back") down.delete(who);
    else if (kind === "wait") await pass(15);
    else if (kind === "leave" && left.size < 2) {
      // Only once the server has everything they wrote: what never left a device is not here.
      down.delete(who);
      for (let i = 0; i < 200 && e.sync?.pending.getSnapshot() !== 0; i++) await pass(10);
      left.add(who);
      e.destroy();
    }
  }
  down.clear();
  await settle();
  await pass(3000);
  const here = editors.filter((_, i) => !left.has(i));
  expect(new Set(here.map((e) => JSON.stringify(e.getJSON()))).size).toBe(1);
  const shown = here[0]?.getText() ?? "";
  for (const c of written) expect(shown.split(c), `${c} in ${shown}`).toHaveLength(2);
  close();
}
