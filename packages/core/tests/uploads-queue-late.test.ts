// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { createAttachmentTray } from "../src/chat/tray.ts";
import { build, createEditor, type Uploader } from "../src/index.ts";

const png = (): File =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])], "one.png", {
    type: "image/png",
  });
const host = () => {
  const upload = vi.fn(async () => ({ url: "https://cdn.test/one.png" }));
  const uploader: Uploader = { sign: () => Promise.reject(new Error("unused")), upload };
  return { upload, uploader };
};
const page = (uploader: Uploader) => {
  const e = createEditor({ preset: "blocks", content: build.doc(build.p()), uploader });
  e.mount(document.createElement("div"));
  return e;
};

it("EC-MED-01 two files taken at once, before the queue's code is here, share one queue", async () => {
  const { upload, uploader } = host();
  const e = page(uploader);
  expect(e.uploads.enabled).toBe(true);
  expect(e.uploads.list()).toEqual([]);
  expect(e.uploads.list()).toBe(e.uploads.list()); // a view reads it as a snapshot
  expect(e.uploads.pending()).toBe(0);
  expect(e.uploads.retry("none")).toBe(false);
  await Promise.all([e.uploads.insertFiles([png()]), e.uploads.insertFiles([png()])]);
  expect(e.uploads.list()).toHaveLength(2);
  await vi.waitFor(() => expect(e.uploads.pending()).toBe(0));
  expect(upload).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(e.getJSON()).match(/cdn\.test/g)).toHaveLength(2);
  e.destroy();
});

it("EC-MED-09 an editor that goes away while the queue's code is on its way sends nothing", async () => {
  const { upload, uploader } = host();
  const e = page(uploader);
  const taken = e.uploads.insertFiles([png()]);
  e.destroy();
  expect(await taken).toEqual({ inserted: [], rejected: [] });
  expect(upload).not.toHaveBeenCalled();
});

it("EC-CHT-07 the tray of a message takes its first files through one queue, and none after it is gone", async () => {
  const { upload, uploader } = host();
  const tray = createAttachmentTray({ uploader, transport: undefined, max: 5 });
  expect(tray.items()).toEqual([]);
  await tray.settled();
  const [a, b] = await Promise.all([tray.addFiles([png()]), tray.addFiles([png()])]);
  expect([a.added, b.added]).toEqual([1, 1]);
  await tray.settled();
  expect(tray.done()).toHaveLength(2);
  const late = createAttachmentTray({ uploader, transport: undefined, max: 5 });
  const taken = late.addFiles([png()]);
  late.dispose();
  expect((await taken).added).toBe(0);
  expect(upload).toHaveBeenCalledTimes(2);
  tray.dispose();
});
