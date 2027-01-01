// @vitest-environment jsdom
import { generateDoc } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type SatrainEditor } from "../src/index.ts";

let open: SatrainEditor | undefined;
afterEach(() => {
  open?.destroy();
  document.body.replaceChildren();
});

describe("EC-LOD-20 · a page is drawn once when it opens", () => {
  for (const preset of [
    "inline",
    "mini",
    "chat",
    "comment",
    "article",
    "blocks",
    "document",
  ] as const) {
    it(`no plugin of "${preset}" brings node or mark views`, () => {
      open = createEditor({ preset });
      open.mount(document.body.appendChild(document.createElement("div")));
      const late = open.tiptap.state.plugins.filter(
        ({ props }) => "nodeViews" in props || "markViews" in props,
      );
      expect(late.map((plugin) => plugin.spec.key)).toEqual([]);
    });
  }

  it("nothing that was drawn is taken out again", () => {
    let removed = 0;
    const remove = Element.prototype.removeChild;
    Element.prototype.removeChild = function <T extends Node>(this: Element, child: T): T {
      if (child instanceof HTMLElement && child.dataset["id"]) removed += 1;
      return remove.call(this, child) as T;
    };
    try {
      open = createEditor({ content: generateDoc({ blocks: 60, seed: 5 }) ?? build.doc() });
      open.mount(document.body.appendChild(document.createElement("div")));
    } finally {
      Element.prototype.removeChild = remove;
    }
    expect(document.querySelectorAll("[data-id]").length).toBeGreaterThan(50);
    expect(removed).toBe(0);
  });
});
