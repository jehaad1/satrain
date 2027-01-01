// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  build,
  createEditor,
  createEndpointUploader,
  type EditorOptions,
  type SatrainEditor,
  type Transport,
  type Uploader,
} from "../src/index.ts";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];
const file = (bytes: number[], name: string, size = 0): File => {
  const made = new File([new Uint8Array(bytes)], name);
  if (size) Object.defineProperty(made, "size", { value: size });
  return made;
};
const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
function mount(options: EditorOptions): SatrainEditor {
  const editor = createEditor({ preset: "blocks", content: build.doc(build.p()), ...options });
  editor.mount(document.body.appendChild(document.createElement("div")));
  open.push(editor);
  return editor;
}
const fine: Transport = async () => ({ status: 200 });
const MB = 1024 * 1024;

describe("docs/guide/media.md · uploads", () => {
  it("the endpoint gets name, type, size and key, and publicUrl goes into the document", async () => {
    const asked: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      asked.push({ url, ...JSON.parse(String(init.body)) });
      return new Response(
        JSON.stringify({ url: "https://s.test/put", publicUrl: "https://cdn.test/p.png" }),
      );
    });
    const uploader = createEndpointUploader({ endpoint: "/api/uploads" });
    const editor = mount({ uploader, uploads: { transport: fine } });
    await editor.uploads.insertFiles([file(PNG, "My photo.png")]);
    await vi.waitFor(() => expect(editor.getHTML()).toContain("https://cdn.test/p.png"));
    expect(asked[0]).toMatchObject({
      url: "/api/uploads",
      name: "My photo.png",
      mime: "image/png",
      size: PNG.length,
    });
    expect(String(asked[0]?.["key"])).toMatch(/^my-photo-[a-z0-9]+\.png$/i);
  });

  it("without limits: 25 MB image, 500 MB video, 100 MB other; the bytes say what it is", async () => {
    const uploader = createEndpointUploader({
      endpoint: "/api/uploads",
      fetch: async () => new Response("{}", { status: 500 }),
    });
    const editor = mount({ uploader, uploads: { transport: fine } });
    const take = async (f: File): Promise<string> => {
      const out = await editor.uploads.insertFiles([f]);
      return out.rejected[0]?.reason ?? out.inserted[0]?.kind ?? "";
    };
    expect(await take(file(PNG, "a.png", 25 * MB))).toBe("image");
    expect(await take(file(PNG, "a.png", 25 * MB + 1))).toBe("too-large");
    expect(await take(file(PDF, "a.pdf", 100 * MB))).toBe("file");
    expect(await take(file(PDF, "a.pdf", 100 * MB + 1))).toBe("too-large");
    expect(await take(file(PDF, "not-a-picture.png"))).toBe("file");
  });

  it("the limits of the sample narrow images, and the other kinds keep theirs", async () => {
    const uploader = createEndpointUploader({
      endpoint: "/api/uploads",
      limits: { image: { maxBytes: 5_000_000, accept: ["image/png", "image/jpeg"] } },
      fetch: async () => new Response("{}", { status: 500 }),
    });
    const editor = mount({ uploader, uploads: { transport: fine } });
    const gif = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0];
    const out = await editor.uploads.insertFiles([
      file(PNG, "big.png", 5_000_001),
      file(gif, "a.gif"),
      file(PDF, "a.pdf", 50 * MB),
    ]);
    expect(out.rejected.map((r) => r.reason)).toEqual(["too-large", "type-not-allowed"]);
    expect(out.inserted.map((r) => r.kind)).toEqual(["file"]);
  });

  it("an own uploader: resolveUrl shows a fresh address, the document keeps the stable one", async () => {
    const uploader: Uploader = {
      sign: async () => ({ url: "https://s.test/put", publicUrl: "https://cdn.test/private.png" }),
      resolveUrl: async (src) => ({ url: `${src}?token=1`, expiresAt: Date.now() + 600_000 }),
    };
    const editor = mount({ uploader, uploads: { transport: fine } });
    await editor.uploads.insertFiles([file(PNG, "a.png")]);
    await vi.waitFor(() =>
      expect(document.body.querySelector("img")?.getAttribute("src")).toContain("?token=1"),
    );
    expect(JSON.stringify(editor.getJSON())).not.toContain("token");
    expect(editor.getHTML()).not.toContain("token");
  });

  it("without an uploader a small file is kept in the document, one over 8 MB is refused", async () => {
    const editor = mount({});
    const small = await editor.uploads.insertFiles([file(PDF, "a.pdf")]);
    expect(small.inserted).toHaveLength(1);
    await vi.waitFor(() => expect(JSON.stringify(editor.getJSON())).toContain("data:"));
    const big = await editor.uploads.insertFiles([file(PDF, "b.pdf", 8 * MB + 1)]);
    expect(big.rejected.map((r) => r.reason)).toEqual(["too-large"]);
  });
});

describe("docs/guide/media.md · embeds and bookmarks", () => {
  const embed = (url: string) => build.doc({ type: "embed", attrs: { url } }, build.p());
  const video = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const frames = (): string[] =>
    [...document.body.querySelectorAll("iframe")].map((f) => f.getAttribute("src") ?? "");

  it("offers a named button and a separate link in a read-only Arabic page", () => {
    const editor = mount({
      mode: "readOnly",
      locale: "ar",
      content: embed(video),
      features: { embed: { clickToLoad: true, noCookie: true } },
    });
    const root = editor.tiptap.view.dom;
    const button = root.querySelector("button");
    expect(button?.type).toBe("button");
    expect(button?.textContent).toBe("تشغيل");
    expect(root.dir).toBe("rtl");
    expect(root.querySelector("a")?.href).toBe(video);
    const before = editor.getJSON();
    button?.focus();
    button?.click();
    const frame = root.querySelector("iframe");
    expect(frame?.src).toContain("youtube-nocookie.com/embed/");
    expect(frame?.getAttribute("sandbox")).toBe(
      "allow-scripts allow-same-origin allow-popups allow-presentation",
    );
    expect(frame?.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    expect(document.activeElement).toBe(frame);
    expect(root.querySelector("a")?.href).toBe(video);
    expect(editor.getJSON()).toEqual(before);
    expect(editor.getHTML()).not.toContain("<iframe");
  });

  it("checks the host policy at play and never offers playback for unknown hosts", () => {
    const url = "https://maps.example.com/here";
    const editor = mount({
      content: embed(url),
      policy: {
        decide: ({ action, detail }) =>
          action === "embed" && detail === url ? { deny: "No frames" } : true,
      },
      features: { embed: { clickToLoad: true, allowHosts: ["maps.example.com"] } },
    });
    const root = editor.tiptap.view.dom;
    const play = root.querySelector("button");
    expect(play?.textContent).toBe("Play");
    play?.click();
    expect(frames()).toEqual([]);
    expect(root.querySelector("a")?.href).toBe(url);
    expect(root.querySelector(".satrain-embed__status")?.textContent).toContain("can’t");
    editor.setContent(embed("https://other.example.com/here"));
    expect(root.querySelector("button")).toBeNull();
    expect(frames()).toEqual([]);
  });

  it("clickToLoad loads nothing from the other site until somebody presses play", async () => {
    const editor = mount({
      content: embed(video),
      features: { embed: { clickToLoad: true, allowHosts: ["maps.example.com"] } },
    });
    expect(frames()).toEqual([]);
    const elsewhere = [...document.body.querySelectorAll("img, source, link[href]")].filter((el) =>
      /youtube|ytimg/.test(el.outerHTML),
    );
    expect(elsewhere).toEqual([]);
    expect(editor.getHTML()).not.toContain("<iframe");
    const card = document.body.querySelector(".satrain-embed");
    const play = card?.querySelector<HTMLElement>("button, [role=button]");
    (play ?? card?.querySelector<HTMLElement>(".satrain-embed__fallback"))?.click();
    await new Promise((done) => setTimeout(done, 300));
    expect(frames(), "the frame loads after the press").toHaveLength(1);
  });

  it("only known sites and allowed hosts are framed", () => {
    mount({
      content: embed("https://maps.example.com/here"),
      features: { embed: { allowHosts: ["maps.example.com"] } },
    });
    expect(frames()).toEqual(["https://maps.example.com/here"]);
    document.body.replaceChildren();
    mount({ content: embed("https://other.example.com/here") });
    expect(frames()).toEqual([]);
  });

  it("the resolver's title is on the card, and with null the card shows the address", async () => {
    const card = (): string => document.body.querySelector(".satrain-bookmark")?.textContent ?? "";
    const seen: string[] = [];
    const editor = mount({
      bookmarkResolver: async (url) => {
        seen.push(url);
        return { title: "A page", siteName: "Example" };
      },
    });
    editor.embeds.insert("bookmark", "https://example.com/a");
    await vi.waitFor(() => expect(card()).toContain("A page"));
    expect(seen).toEqual(["https://example.com/a"]);
    document.body.replaceChildren();
    const other = mount({ bookmarkResolver: async () => null });
    other.embeds.insert("bookmark", "https://example.com/a");
    await vi.waitFor(() => expect(card()).toContain("example.com"));
  });
});
