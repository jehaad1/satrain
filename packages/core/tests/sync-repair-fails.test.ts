// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { build } from "../src/index.ts";
import type { Rebase } from "../src/sync/each-once.ts";
import { room } from "./sync-room.ts";

const bases: string[] = [];
vi.mock("../src/sync/each-once.ts", () => ({
  eachOnce: ({ base }: Rebase) => {
    bases.push(base.textBetween(0, base.content.size, "|"));
    throw new Error("repair");
  },
}));

it("EC-SYN-88: a repair that fails is reported, and the next change starts from the page of the server", async () => {
  const { editors, down, faults, settle } = await room(
    build.doc(...["one", "two", "six"].map((words) => build.p(build.text(words)))),
  );
  const [anna, omar] = editors;
  if (!anna || !omar) throw new Error("two editors expected");
  for (const word of ["RED ", "BLUE "]) {
    down.add(0);
    anna.tiptap.view.dispatch(anna.tiptap.state.tr.insertText(word, 1));
    const last = omar.blocks.list().at(-1);
    if (last) omar.blocks.remove(last.id);
    await settle();
    down.delete(0);
    await settle().catch((fault) => expect(fault).toEqual(new Error("repair")));
    expect(faults.splice(0)).toEqual([new Error("repair")]);
  }
  expect(bases).toEqual(["one|two|six", "RED one|two"]);
  expect(anna.blocks.list().map(({ text }) => text)).toEqual(["BLUE RED one"]);
  expect(omar.getJSON()).toEqual(anna.getJSON());
});
