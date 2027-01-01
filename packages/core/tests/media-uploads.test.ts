// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  build,
  createEditor,
  type JSONObject,
  type NoticeEvent,
  type SatrainEditor,
  type Transport,
  type Uploader,
} from "../src/index.ts";

const T = build.text;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];
const file = (bytes: number[], name: string, type = ""): File =>
  new File([new Uint8Array(bytes)], name, { type });

/** A fake object store whose uploads can be held and released by the test. */
function fakeStore() {
  let hold = false;
  const gates: (() => void)[] = [];
  const sent: string[] = [];
  const transport: Transport = async (req, progress) => {
    sent.push(req.url);
    progress(1, 2);
    if (hold)
      await new Promise<void>((resolve, reject) => {
        gates.push(resolve);
        req.signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      });
    return { status: 200 };
  };
  const uploader: Uploader = {
    sign: async (meta) => ({
      url: `https://s3.test/${meta.key}`,
      publicUrl: `https://cdn.test/${meta.key}`,
    }),
  };
  return {
    transport,
    uploader,
    sent,
    hold: () => (hold = true),
    release: () => {
      hold = false;
      for (const g of gates.splice(0)) g();
    },
  };
}

const open: SatrainEditor[] = [];
function mk(
  opts: {
    blocks?: JSONObject[];
    mode?: "edit" | "readOnly";
    store?: ReturnType<typeof fakeStore> | false | null;
  } = {},
) {
  const store = opts.store === undefined ? fakeStore() : opts.store;
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({
    preset: "blocks",
    content: build.doc(...(opts.blocks ?? [build.p()])),
    ...(opts.mode ? { mode: opts.mode } : {}),
    ...(store
      ? { uploader: store.uploader, uploads: { transport: store.transport } }
      : store === false
        ? { uploader: false as const }
        : {}),
  });
  e.mount(el);
  open.push(e);
  return { e, store: store || null };
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

interface TNode {
  readonly type: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: readonly TNode[];
}
const media = (e: SatrainEditor): TNode[] =>
  ((e.getJSON({ compact: false }) as unknown as TNode).content ?? []).filter((n) =>
    ["image", "video", "audio", "file"].includes(n.type),
  );
const until = async (cond: () => boolean): Promise<void> => {
  for (let i = 0; i < 300 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
  if (!cond()) throw new Error("timeout");
};
const notices = (e: SatrainEditor): NoticeEvent[] => {
  const out: NoticeEvent[] = [];
  e.on("notice", (n) => out.push(n));
  return out;
};

describe("uploads · placeholders", () => {
  it("EC-MED-01 EC-UND-04 files become placeholders in order as ONE undo step, then complete without a history step", async () => {
    const { e, store } = mk({ blocks: [build.p(T("before"))] });
    store?.hold();
    const result = await e.uploads.insertFiles([
      file(PNG, "a.png", "image/png"),
      file(PDF, "b.pdf", "application/pdf"),
      file(PNG, "c.png"),
    ]);
    expect(result.inserted.map((i) => i.kind)).toEqual(["image", "file", "image"]);
    const nodes = media(e);
    expect(nodes.map((n) => n.type)).toEqual(["image", "file", "image"]);
    expect(
      nodes.every((n) => typeof n.attrs?.["uploadId"] === "string" && n.attrs["src"] === null),
    ).toBe(true);
    expect(nodes[1]?.attrs).toMatchObject({ name: "b.pdf", mime: "application/pdf" });
    expect(e.uploads.pending()).toBe(3);
    store?.release();
    await until(() => e.uploads.pending() === 0);
    await until(() => media(e).every((n) => n.attrs?.["uploadId"] === null));
    expect(media(e).every((n) => /^https:\/\/cdn\.test\//.test(String(n.attrs?.["src"])))).toBe(
      true,
    );
    // The three insertions were one step; the swaps were none: one undo removes all three.
    e.commands.undo();
    expect(media(e)).toHaveLength(0);
    // EC-MED-12: redo restores the nodes WITH their final src (no re-upload).
    const sentBefore = (store || null)?.sent.length;
    e.commands.redo();
    expect(media(e)).toHaveLength(3);
    expect(
      media(e).every(
        (n) =>
          /^https:\/\/cdn\.test\//.test(String(n.attrs?.["src"])) && n.attrs?.["uploadId"] === null,
      ),
    ).toBe(true);
    expect((store || null)?.sent.length).toBe(sentBefore);
  });

  it("EC-MED-53 a file that cannot be read is named, and the files beside it still come in", async () => {
    const { e } = mk();
    const got = notices(e);
    // What a dropped folder is to the page: a name and a size, and no bytes.
    const folder = file(PNG, "Holiday");
    const refuse = (): Promise<ArrayBuffer> =>
      Promise.reject(new DOMException("gone", "NotReadableError"));
    Object.defineProperty(folder, "slice", { value: () => ({ arrayBuffer: refuse }) });
    const r = await e.uploads.insertFiles([folder, file(PNG, "a.png", "image/png")]);
    expect(r.rejected).toEqual([{ name: "Holiday", reason: "unreadable" }]);
    expect(r.inserted.map((f) => f.name)).toEqual(["a.png"]);
    expect(got.map((n) => `${n.code}: ${n.message}`)).toEqual([
      "upload.unreadable: “Holiday” can’t be read. If it’s a folder, add the files in it.",
    ]);
  });

  it("EC-MED-05 rejected files raise a notice and leave no placeholder", async () => {
    const { e } = mk();
    const got = notices(e);
    const r = await e.uploads.insertFiles([
      new File([], "empty.png", { type: "image/png" }),
      file([1, 2, 3, 4], "fake.png", "image/png"),
    ]);
    expect(r.rejected.map((x) => x.reason)).toEqual(["empty", "type-mismatch"]);
    expect(media(e)).toHaveLength(0);
    expect(got.map((n) => n.code)).toEqual(["upload.empty", "upload.type-mismatch"].map((c) => c));
  });

  it("EC-MED-11 deleting a placeholder aborts its upload", async () => {
    const { e, store } = mk();
    store?.hold();
    await e.uploads.insertFiles([file(PNG, "a.png", "image/png")]);
    const id = media(e)[0]?.attrs?.["uploadId"] as string;
    await until(() => ((store || null)?.sent.length ?? 0) === 1);
    e.uploads.cancel(id);
    expect(media(e)).toHaveLength(0);
    await until(() => e.uploads.get(id) === undefined);
    expect(e.uploads.pending()).toBe(0);
  });

  it("EC-MED-09 a failed upload leaves a retryable placeholder; retry completes it", async () => {
    const store = fakeStore();
    let fail = true;
    const inner = store.transport;
    const transport: Transport = async (req, p) =>
      fail ? inner(req, p).then(() => ({ status: 500 })) : inner(req, p);
    const el = document.createElement("div");
    document.body.append(el);
    const e = createEditor({
      preset: "blocks",
      content: build.doc(build.p()),
      uploader: store.uploader,
      uploads: { transport },
    });
    e.mount(el);
    open.push(e);
    const got = notices(e);
    await e.uploads.insertFiles([file(PNG, "a.png", "image/png")]);
    const id = media(e)[0]?.attrs?.["uploadId"] as string;
    await until(() => e.uploads.stateOf(id) === "failed");
    expect(got.map((n) => n.code)).toContain("upload.failed");
    expect(el.querySelector('[data-upload-state="failed"]')).not.toBeNull();
    fail = false;
    expect(e.uploads.retry(id)).toBe(true);
    await until(() => media(e)[0]?.attrs?.["uploadId"] === null);
  });

  it("EC-MED-15 a placeholder loaded without a live upload is shown as interrupted, never as a spinner", () => {
    const { e } = mk({
      blocks: [{ type: "image", attrs: { src: null, uploadId: "abcdef123456" } }],
    });
    expect(e.tiptap.view.dom.querySelector('[data-upload-state="interrupted"]')).not.toBeNull();
    expect(e.uploads.stateOf("abcdef123456")).toBe("interrupted");
  });

  it("EC-MED-29 a read-only editor takes no files", async () => {
    const { e, store } = mk({ mode: "readOnly" });
    const r = await e.uploads.insertFiles([file(PNG, "a.png", "image/png")]);
    expect(r.inserted).toHaveLength(0);
    expect(media(e)).toHaveLength(0);
    expect((store || null)?.sent).toHaveLength(0);
  });

  it("`uploader: false` takes no files and says so", async () => {
    const { e } = mk({ store: false });
    const got = notices(e);
    expect(e.uploads.enabled).toBe(false);
    await e.uploads.insertFiles([file(PNG, "a.png", "image/png")]);
    expect(got.map((n) => n.code)).toEqual(["upload.noUploader"]);
  });

  it("EC-MED-36 without an uploader a file is kept in the document, and opens again from its JSON, HTML and Markdown", async () => {
    const { e } = mk({ store: null });
    expect(e.uploads.enabled).toBe(true);
    await e.uploads.insertFiles([
      file(PNG, "a.png", "image/png"),
      file(PDF, "b.pdf", "application/pdf"),
    ]);
    await vi.waitFor(() => expect(e.uploads.pending()).toBe(0));
    const [image, saved] = media(e);
    expect(image?.attrs?.["src"]).toMatch(/^data:image\/png;base64,iVBOR/);
    // Any other file is something to save, never something to open as a page.
    expect(saved?.attrs?.["src"]).toMatch(/^data:application\/octet-stream;base64,JVBERi0x/);
    const again = createEditor({ preset: "blocks", content: e.getJSON() });
    open.push(again);
    expect(again.getJSON()).toEqual(e.getJSON());
    expect(again.getHTML()).toContain("data:image/png;base64,iVBOR");
    expect(JSON.stringify(again.getMarkdown())).toContain("data:image/png;base64,iVBOR");
  });

  it("EC-MED-36 a picture longer than an address may be is never cut", () => {
    const src = `data:image/png;base64,${"iVBORw0KGgo".repeat(4000)}`;
    const { e } = mk({ blocks: [build.node("image", { src })] });
    expect(media(e)[0]?.attrs?.["src"]).toBe(src);
  });

  it("a DLP policy can veto uploads", async () => {
    const store = fakeStore();
    const el = document.createElement("div");
    document.body.append(el);
    const e = createEditor({
      preset: "blocks",
      uploader: store.uploader,
      uploads: { transport: store.transport },
      policy: { decide: (c) => (c.action === "upload" ? { deny: "no" } : true) },
    });
    e.mount(el);
    open.push(e);
    const r = await e.uploads.insertFiles([file(PNG, "a.png", "image/png")]);
    expect(r.inserted).toHaveLength(0);
    expect(store.sent).toHaveLength(0);
  });

  it("EC-MED-01 a file DROP inserts the placeholder at the drop position (pos), not the caret", async () => {
    const { e } = mk({ blocks: [build.p(T("one")), build.p(T("two")), build.p(T("three"))] });
    e.selection.set(e.tiptap.state.doc.content.size - 1);
    const firstEnd = e.tiptap.state.doc.child(0).nodeSize;
    await e.uploads.insertFiles([file(PNG, "a.png", "image/png")], { pos: 2 });
    const order = ((e.getJSON({ compact: false }) as unknown as TNode).content ?? []).map(
      (n) => n.type,
    );
    expect(order.indexOf("image")).toBeLessThanOrEqual(2);
    expect(firstEnd).toBeGreaterThan(0);
  });

  it("a paste event carrying files goes to the upload pipeline", async () => {
    const { e, store } = mk();
    const png = file(PNG, "image.png", "image/png");
    const dt = {
      files: [png],
      types: ["Files"],
      items: [],
      getData: () => "",
      setData: () => undefined,
    };
    const ev = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
      clipboardData: dt,
    });
    e.tiptap.view.dom.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    await until(() => media(e).length === 1);
    await until(() => ((store || null)?.sent.length ?? 0) === 1);
    expect(media(e)[0]?.type).toBe("image");
  });
});
