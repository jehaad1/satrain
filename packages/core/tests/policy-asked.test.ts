// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  build,
  createEditor,
  createRedactor,
  type JSONObject,
  type Policy,
  type PolicyContext,
  redactDoc,
  type SatrainEditor,
  type Uploader,
} from "../src/index.ts";

const made: SatrainEditor[] = [];
afterEach(() => {
  for (const e of made.splice(0)) e.destroy();
  document.body.replaceChildren();
});
function make(decide: NonNullable<Policy["decide"]>, uploader?: Uploader): SatrainEditor {
  const e = createEditor({
    preset: "blocks",
    content: build.doc(build.p(build.text("words"))),
    policy: { decide },
    // Nothing leaves this computer, also when a rule is not asked.
    ...(uploader ? { uploader, uploads: { transport: async () => ({ status: 200 }) } } : {}),
  });
  made.push(e);
  const el = document.createElement("div");
  document.body.append(el);
  e.mount(el);
  return e;
}
const typesOf = (e: SatrainEditor): unknown[] =>
  (e.getJSON()["content"] as JSONObject[]).map((n) => n["type"]);

describe("EC-SEC-23 · the rules of a host are asked, with what they need to decide", () => {
  it("an upload is asked about file by file, with its type and its size", async () => {
    const asked: PolicyContext[] = [];
    let signed = 0;
    const e = make(
      (ctx) => {
        if (ctx.action !== "upload") return true;
        asked.push(ctx);
        return (ctx.size ?? 0) > 1000 ? { deny: "too large" } : true;
      },
      {
        sign: async () => {
          signed++;
          return { url: "https://up.example.com/x", publicUrl: "https://up.example.com/x" };
        },
      },
    );
    const file = (size: number): File =>
      new File(["x".repeat(size)], "a.pdf", { type: "application/pdf" });
    // What is refused stays out, and what is allowed comes in without it.
    const { inserted, rejected } = await e.uploads.insertFiles([file(10), file(2000), file(20)]);
    expect(inserted).toHaveLength(2);
    expect(rejected).toEqual([{ name: "a.pdf", reason: "denied" }]);
    expect(asked).toEqual([
      { action: "upload", detail: "application/pdf", size: 10 },
      { action: "upload", detail: "application/pdf", size: 2000 },
      { action: "upload", detail: "application/pdf", size: 20 },
    ]);
    expect(await e.uploads.attachFile("u1", file(3000))).toBe(false);
    expect(asked).toHaveLength(4);
    expect(signed).toBe(2);
    expect(typesOf(e).filter((t) => t !== "paragraph")).toHaveLength(2);
  });

  it("an embed is asked about with its address, wherever it is made from", () => {
    const asked: PolicyContext[] = [];
    const e = make((ctx) => {
      if (ctx.action !== "embed") return true;
      asked.push(ctx);
      return ctx.detail?.startsWith("https://www.youtube.com/") ? true : { deny: "only YouTube" };
    });
    const other = "https://vimeo.com/123456789";
    const allowed = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    expect(e.embeds.insert("embed", other)).toBe(false);
    expect(typesOf(e)).not.toContain("embed");
    e.setContent(build.doc(build.p(build.text(other))));
    expect(e.embeds.convertLink({ from: 1, to: 1 + other.length }, "embed")).toBe(false);
    expect(typesOf(e)).not.toContain("embed");
    expect(asked).toEqual([
      { action: "embed", detail: other },
      { action: "embed", detail: other },
    ]);
    expect(e.embeds.insert("embed", allowed)).toBe(true);
    expect(typesOf(e)).toContain("embed");
  });

  it("pasted content is asked about with where it comes from", () => {
    const e = make((ctx) =>
      ctx.action === "paste" && ctx.detail !== "satrain" ? { deny: "own copies only" } : true,
    );
    e.setContent(build.doc(build.p()));
    e.clipboard.paste({ text: "from outside" });
    e.clipboard.paste({ html: "<p>from outside</p>", text: "from outside" });
    expect(e.getText()).toBe("");
    const own = createEditor({ preset: "blocks", content: build.doc(build.p(build.text("own"))) });
    made.push(own);
    const slice = own.tiptap.state.doc.slice(0, own.tiptap.state.doc.content.size).toJSON();
    const satrain = { format: "satrain-slice", version: 1, source: "x", cut: false, slice };
    e.clipboard.paste({ satrain: JSON.stringify(satrain) });
    expect(e.getText().trim()).toBe("own");
  });

  it("personal data is hidden in a time that follows the length of the text", () => {
    const policy = createRedactor(undefined, ["export"]);
    const hide = (text: string): string => policy.redact?.(text, "export") ?? "";
    const start = performance.now();
    redactDoc(build.doc(build.p(build.text("a".repeat(100_000)))), hide);
    expect(performance.now() - start).toBeLessThan(2000);
    expect(hide("a@b.co, c.d+e@example.com")).toBe("[redacted:email], [redacted:email]");
  }, 60_000);
});
