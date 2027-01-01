// @vitest-environment jsdom
import {
  type BlockId,
  build,
  createEditor,
  memoryKeyValue,
  type SatrainEditor,
} from "@satrain/core";
import { Editor, SyncStatusIndicator } from "@satrain/react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { type YProviderLike, yjsSync } from "../src/index.ts";

const me = { id: "ada", name: "Ada" };
const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
const tick = (ms = 60): Promise<void> => new Promise((done) => setTimeout(done, ms));
function mount(options: Parameters<typeof createEditor>[0]): SatrainEditor {
  const editor = createEditor({ preset: "blocks", ...options });
  editor.mount(document.body.appendChild(document.createElement("div")));
  open.push(editor);
  return editor;
}
/** Two documents that hear each other unless the line is cut. */
function pair() {
  const [a, b] = [new Y.Doc(), new Y.Doc()];
  let cut = false;
  const join = (from: Y.Doc, to: Y.Doc): void => {
    from.on("update", (u: Uint8Array, origin: unknown) => {
      if (!cut && origin !== "far") Y.applyUpdate(to, u, "far");
    });
  };
  join(a, b);
  join(b, a);
  return {
    a,
    b,
    cut: () => {
      cut = true;
    },
    heal: () => {
      cut = false;
      Y.applyUpdate(a, Y.encodeStateAsUpdate(b), "far");
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a), "far");
    },
  };
}
const content = () => build.doc(build.p(build.text("one")), build.p(build.text("two")));
const end = (e: SatrainEditor): number => e.tiptap.state.doc.content.size - 1;

describe("docs/guide/collaboration.md · with Yjs", () => {
  it("the page of the guide: the indicator follows the connection of the provider", {
    timeout: 15_000,
  }, async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const doc = new Y.Doc();
    const listeners = new Map<string, (value: never) => void>();
    const provider: YProviderLike = {
      synced: false,
      on: (event, listener) => void listeners.set(event, listener),
    };
    const sync = yjsSync({ doc, provider, user: me });
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(
        <Editor preset="blocks" sync={sync}>
          <SyncStatusIndicator />
        </Editor>,
      ),
    );
    const tell = async (event: string, value: unknown): Promise<string> => {
      await act(async () => {
        listeners.get(event)?.(value as never); // as-ok: what a y-websocket provider sends
        await tick(1800);
      });
      return `${sync.status.getSnapshot()} | ${host.textContent}`;
    };
    expect(await tell("status", { status: "connected" })).toMatch(/connecting|syncing|synced/);
    expect(await tell("sync", true)).toMatch(/^synced \|.*(saved|synced)/i);
    expect(await tell("status", { status: "disconnected" })).toMatch(/^offline \|.*offline/i);
    await act(async () => root.unmount());
  });

  it("only who made the document fills it, and a read-only page shows what others write", async () => {
    const { a, b } = pair();
    const ada = mount({ sync: yjsSync({ doc: a, user: me, seed: { creator: true, content } }) });
    await tick();
    const reader = mount({
      mode: "readOnly",
      sync: yjsSync({ doc: b, seed: { creator: false, content } }),
    });
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a), "far");
    await tick();
    ada.selection.set(end(ada));
    ada.commands.insertText(" more");
    await tick();
    expect(reader.getText()).toBe(ada.getText());
    expect(reader.getText().match(/one/g)).toHaveLength(1);
    expect(reader.getText()).toContain("two more");
  });

  it("the journal is off while sync is set", async () => {
    const store = memoryKeyValue();
    const writes = vi.spyOn(store, "set");
    const editor = mount({
      sync: yjsSync({ doc: new Y.Doc(), user: me, seed: { creator: true, content } }),
      journal: { store, docId: "d" },
    });
    await tick();
    editor.commands.insertText("typed");
    await editor.recovery.flush();
    expect(writes).not.toHaveBeenCalled();
  });

  it("a deleted block comes back with twelve new letters, and goes with eleven", async () => {
    const meet = async (letters: string): Promise<string> => {
      const { a, b, cut, heal } = pair();
      const ada = mount({ sync: yjsSync({ doc: a, user: me, seed: { creator: true, content } }) });
      await tick();
      const bob = mount({ sync: yjsSync({ doc: b, user: { id: "bo", name: "Bo" } }) });
      Y.applyUpdate(b, Y.encodeStateAsUpdate(a), "far");
      await tick();
      cut();
      ada.blocks.remove(ada.tiptap.state.doc.child(1).attrs["id"] as BlockId); // as-ok: every block has one
      bob.selection.set(end(bob));
      for (const letter of letters) bob.commands.insertText(letter);
      await tick();
      heal();
      await vi.waitFor(() => expect(bob.getText()).toBe(ada.getText()));
      await tick(200);
      return ada.getText();
    };
    expect(await meet("abcdefghijkl")).toContain("abcdefghijkl");
    expect(await meet("abcdefghijk")).not.toContain("abcdefghijk");
  });
});
