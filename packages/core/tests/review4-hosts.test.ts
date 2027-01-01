// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  build,
  createEditor,
  type JSONObject,
  type PolicyContext,
  type SatrainEditor,
} from "../src/index.ts";
import {
  composeDocumentStores,
  type DocumentStore,
  memoryDocumentStore,
} from "../src/stores/index.ts";

const made: SatrainEditor[] = [];
afterEach(() => {
  for (const e of made.splice(0)) e.destroy();
  document.body.replaceChildren();
});
const page = (words: string): JSONObject => build.doc(build.p(build.text(words)));
const VIDEO = "https://vimeo.com/123456789";
const embed: JSONObject = { type: "embed", attrs: { url: VIDEO } };

/** An editor whose host allows everything but embedded pages. */
function make(): { editor: SatrainEditor; asked: PolicyContext[] } {
  const asked: PolicyContext[] = [];
  const editor = createEditor({
    preset: "blocks",
    content: page("words"),
    policy: {
      decide: (ctx) => {
        if (ctx.action !== "embed") return true;
        asked.push(ctx);
        return { deny: "no pages of others" };
      },
    },
  });
  made.push(editor);
  const el = document.createElement("div");
  document.body.append(el);
  editor.mount(el);
  return { editor, asked };
}
const embeds = (e: SatrainEditor): number =>
  (e.getJSON()["content"] as JSONObject[]).filter((n) => n["type"] === "embed").length;

describe("EC-SEC-23 · the rule for embedded pages, on every way a person has", () => {
  it("is asked when a copied block is pasted", async () => {
    const { editor, asked } = make();
    const slice = { content: [embed], openStart: 0, openEnd: 0 };
    const satrain = { format: "satrain-slice", version: 1, source: "x", cut: false, slice };
    const first = editor.clipboard.paste({ satrain: JSON.stringify(satrain) });
    await first.done;
    expect(asked).toEqual([{ action: "embed", detail: VIDEO }]);
    expect(embeds(editor)).toBe(0);
  });

  it("is asked for what an agent inserts", async () => {
    const { editor, asked } = make();
    const after = editor.blocks.list()[0]?.id ?? "";
    await editor.agent.applyOperations([
      { op: "insert_blocks", position: { after }, blocks: [embed] },
    ] as never); // as-ok: ids are plain text here
    expect(asked).toEqual([{ action: "embed", detail: VIDEO }]);
    expect(embeds(editor)).toBe(0);
  });
});

describe("EC-SEC-20 · a cache that is full", () => {
  it("loses its older words when it can, so that a reload does not open them either", async () => {
    const remote = memoryDocumentStore();
    const kept = memoryDocumentStore();
    const cache: DocumentStore = {
      ...kept,
      save: (id, json, o) =>
        o.saveId === "2" ? Promise.reject(new Error("full")) : kept.save(id, json, o),
    };
    const open = () => composeDocumentStores({ read: [cache, remote], write: remote, cache });
    const old = await open().save("d", page("old"), { baseVersion: null, saveId: "1" });
    const baseVersion = old.ok ? old.version : null;
    await open().save("d", page("new"), { baseVersion, saveId: "2" });
    expect(JSON.stringify((await open().load("d"))?.json)).toContain("new");
  });

  it("does not give back older words than the ones that were saved", async () => {
    const remote = memoryDocumentStore();
    const kept = memoryDocumentStore();
    let full = false;
    const cache: DocumentStore = {
      ...kept,
      save: async (...a) => {
        if (full) throw new Error("QuotaExceededError");
        return kept.save(...a);
      },
    };
    const store = composeDocumentStores({ read: [remote], write: remote, cache });
    const old = await store.save("d", page("old"), { baseVersion: null, saveId: "1" });
    full = true;
    const saved = await store.save("d", page("new"), {
      baseVersion: old.ok ? old.version : null,
      saveId: "2",
    });
    expect(saved.ok).toBe(true);
    expect(JSON.stringify((await store.load("d"))?.json)).toContain("new");
  });
});
