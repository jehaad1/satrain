// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  build,
  createEditor,
  type JSONObject,
  type SatrainEditor,
  type Uploader,
} from "../src/index.ts";

const SRC = "https://bucket.test/a";
const open: SatrainEditor[] = [];
let went: { href: string; target: string; download: string }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  went = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    went.push({ href: this.href, target: this.target, download: this.download });
  });
});
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mk(resolveUrl: Uploader["resolveUrl"], blocks: JSONObject[], mode = "readOnly" as const) {
  const el = document.createElement("div");
  document.body.append(el);
  const uploader: Uploader = { sign: async () => ({ url: "x", publicUrl: "x" }) };
  const e = createEditor({
    preset: "blocks",
    mode,
    content: build.doc(...blocks),
    uploader: resolveUrl ? { ...uploader, resolveUrl } : uploader,
  });
  const notices: string[] = [];
  e.on("notice", (n) => notices.push(n.code));
  e.mount(el);
  open.push(e);
  return { e, el, notices };
}
const file = build.node("file", { src: `${SRC}.pdf`, name: "Plan.pdf" });
const press = (el: Element, init: MouseEventInit = {}): MouseEvent => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  el.querySelector(".satrain-file__link")?.dispatchEvent(event);
  return event;
};
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);

describe("EC-MED-55 · a private address is signed wherever it is used, and once", () => {
  it("the link of a file opens the signed address beside the page, under its own name", async () => {
    let n = 0;
    const resolveUrl = vi.fn(async () => ({
      url: `${SRC}.pdf?sig=${++n}`,
      expiresAt: Date.now() + 60_000,
    }));
    const { el } = mk(resolveUrl, [file]);
    expect(press(el).defaultPrevented).toBe(true); // never the bare address
    await vi.waitFor(() => expect(went).toHaveLength(1));
    expect(resolveUrl).toHaveBeenCalledWith(`${SRC}.pdf`, { kind: "file" });
    expect(went[0]).toEqual({
      href: `${SRC}.pdf?sig=1`,
      target: "_blank",
      download: "Plan.pdf",
    });
    press(el); // still good: at once, so that no browser takes it for a popup
    expect(went).toHaveLength(2);
    expect(resolveUrl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(55_000);
    press(el);
    await settle();
    expect(went[2]?.href).toBe(`${SRC}.pdf?sig=2`);
  });

  it("without a resolver the link is an ordinary one", () => {
    const { el } = mk(undefined, [file]);
    expect(press(el).defaultPrevented).toBe(false);
  });

  it("an address that cannot be signed is told, and pressing again asks again", async () => {
    const resolveUrl = vi.fn(async () => Promise.reject(new Error("no")));
    const { el, notices } = mk(resolveUrl, [file]);
    press(el);
    await vi.waitFor(() => expect(notices).toEqual(["media.load-failed"]));
    press(el);
    await settle();
    expect(resolveUrl).toHaveBeenCalledTimes(2);
    expect(went).toEqual([]);
  });

  it("one picture shown in several places is signed once", async () => {
    const resolveUrl = vi.fn(async () => {
      await new Promise((done) => setTimeout(done, 100));
      return { url: `${SRC}.png?sig=1`, expiresAt: Date.now() + 3_600_000 };
    });
    const image = build.node("image", { src: `${SRC}.png` });
    const { el } = mk(resolveUrl, [image, image, image]);
    await vi.advanceTimersByTimeAsync(200);
    const shown = [...el.querySelectorAll("img")].map((i) => i.getAttribute("src"));
    expect(shown).toEqual(Array(3).fill(`${SRC}.png?sig=1`));
    expect(resolveUrl).toHaveBeenCalledTimes(1);
  });

  it("a cover or a row's file asks for its address by itself, and is answered at once the next time", async () => {
    const resolveUrl = vi.fn(async () => ({
      url: `${SRC}.png?sig=1`,
      expiresAt: Date.now() + 3_600_000,
    }));
    const { e } = mk(resolveUrl, [build.p()]);
    const both = [1, 2].map(() => e.uploads.addressOf(`${SRC}.png`, "image"));
    expect(await Promise.all(both)).toEqual([`${SRC}.png?sig=1`, `${SRC}.png?sig=1`]);
    expect(e.uploads.addressOf(`${SRC}.png`, "image")).toBe(`${SRC}.png?sig=1`);
    expect(resolveUrl).toHaveBeenCalledTimes(1);
    expect(e.uploads.addressOf("data:image/png;base64,AA", "image")).toMatch(/^data:/);
    expect(mk(undefined, []).e.uploads.addressOf(`${SRC}.png`, "image")).toBe(`${SRC}.png`);
  });

  it("a film whose address ran out goes on where it was", async () => {
    let n = 0;
    const resolveUrl = vi.fn(async () => ({ url: `${SRC}.mp4?sig=${++n}` }));
    const { el } = mk(resolveUrl, [build.node("video", { src: `${SRC}.mp4` })]);
    await vi.waitFor(() => expect(el.querySelector("video")?.getAttribute("src")).toContain("=1"));
    const film = el.querySelector("video");
    if (!film) throw new Error("no film");
    const play = vi.fn(async () => undefined);
    Object.assign(film, { play });
    film.dispatchEvent(new Event("loadeddata"));
    Object.defineProperty(film, "paused", { configurable: true, value: false });
    Object.defineProperty(film, "currentTime", { configurable: true, writable: true, value: 42 });
    film.dispatchEvent(new Event("error"));
    await settle();
    expect(film.getAttribute("src")).toContain("=2");
    film.currentTime = 0; // what a new address does
    film.dispatchEvent(new Event("loadedmetadata"));
    expect(film.currentTime).toBe(42);
    expect(play).toHaveBeenCalledOnce();
  });
});
