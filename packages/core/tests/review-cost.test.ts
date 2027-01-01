// @vitest-environment jsdom

import { expect, it } from "vitest";
import { build, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { room } from "./sync-room.ts";

/** The real clock: the one of the page stands still in `sync-room.ts`. */
const clock = performance.now.bind(performance);
const WORDS =
  "the and of to in is that it was for on are with they be at one have this from by hot word but what some we can out other were all there when up use your how said an each she which do their time if will way about many then them write would like so these her long make thing see him two has look more day could go come did number sound no most people my over know water than call first who may down side been now find".split(
    " ",
  );
let state = 7;
const next = (): number => {
  state = (state * 48_271) % 2_147_483_647;
  return state / 2_147_483_647;
};
const page = (lines: number): JSONObject =>
  build.doc(
    ...Array.from({ length: lines }, () =>
      build.p(
        build.text(
          Array.from({ length: 12 }, () => WORDS[Math.floor(next() * WORDS.length)]).join(" "),
        ),
      ),
    ),
  );

/** The best of three: how long an editor of a shared page needs to put this many other lines in the place of all. */
async function pasteOverAll(lines: number): Promise<number> {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 3; i++) {
    const { editors } = await room(page(lines), 1);
    const [editor] = editors as [SatrainEditor]; // as-ok: one was asked for
    const { state: old } = editor.tiptap;
    const { content } = old.schema.nodeFromJSON(page(lines));
    const since = clock();
    editor.tiptap.view.dispatch(old.tr.replaceWith(0, old.doc.content.size, content));
    best = Math.min(best, clock() - since);
    editor.destroy();
  }
  return best;
}

it("review: four times as many lines pasted over a shared page take about four times as long, and not sixteen", async () => {
  await pasteOverAll(10); // the first one is slower
  const [few, many] = [await pasteOverAll(20), await pasteOverAll(80)];
  expect(many / few, `${few.toFixed(0)} ms and ${many.toFixed(0)} ms`).toBeLessThan(9);
});
