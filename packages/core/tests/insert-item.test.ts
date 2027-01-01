// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

let editor: SatrainEditor | undefined;
afterEach(() => editor?.destroy());

const p = (text: string): JSONObject => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("EC-LST-19 an item is added next to an item by id", () => {
  for (const [list, item] of [
    ["bulletList", "listItem"],
    ["orderedList", "listItem"],
    ["taskList", "taskItem"],
  ] as const)
    it(`${list}: the new item is in the list, with the id that is given back`, () => {
      const items = [p("One"), p("Two")].map((one) => ({ type: item, content: [one] }));
      editor = createEditor({
        preset: "blocks",
        content: { type: "doc", content: [{ type: list, content: items }] },
      });
      const e = editor;
      e.mount(document.createElement("div"));
      const first = e.blocks.list().find((b) => b.type === item);
      const made = e.blocks.insert(
        { type: item, content: [{ type: "paragraph" }] },
        { after: first?.id as never },
      );
      expect(made).toHaveLength(1);
      const now = e.blocks.list().filter((b) => b.type === item);
      expect(now.map((b) => b.text)).toEqual(["One", "", "Two"]);
      expect(now[1]?.id).toBe(made[0]);
      expect(e.blocks.list({ depth: 0 }).map((b) => b.type)).toEqual([list]);
      e.commands.undo();
      expect(e.blocks.list().filter((b) => b.type === item)).toHaveLength(2);
    });
});
