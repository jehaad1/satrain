// @vitest-environment node
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Content, Editor } from "../src/index.ts";
import { ChatComposer, CommentEditor } from "../src/profiles.tsx";

const doc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Text without ids." }] },
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: false },
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Pay the rent " },
                {
                  type: "text",
                  text: "@friday",
                  marks: [{ type: "due", attrs: { date: "2026-12-25" } }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

/**
 * A framework that makes pages at build time (Next.js with Cache Components) stops where a component reads a clock or
 * a random number. The nearest boundary then shows its fallback; without one the build fails.
 */
describe("EC-SSR-09 · a page made ahead of time", () => {
  const stop = (what: string) => (): never => {
    throw new Error(`stopped at ${what}`);
  };
  beforeEach(() => {
    vi.spyOn(crypto, "getRandomValues").mockImplementation(stop("crypto.getRandomValues()"));
    vi.spyOn(crypto, "randomUUID").mockImplementation(stop("crypto.randomUUID()"));
    vi.spyOn(Math, "random").mockImplementation(stop("Math.random()"));
    vi.spyOn(Date, "now").mockImplementation(stop("Date.now()"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["<Editor />", () => <Editor />],
    ["the document preset", () => <Editor preset="document" toolbar statusBar />],
    ["a comment box", () => <CommentEditor placeholder="Reply" />],
    ["a chat box", () => <ChatComposer onSubmit={async () => undefined} />],
  ])("%s does not stop the page", (_name, view) => {
    const html = renderToString(<main>before{view()}after</main>);
    expect(html).toContain("before");
    expect(html).toContain("after");
    expect(html).toContain("satrain-root");
  });

  it("the document is readable in the page, in the place and with the marks of its editor", () => {
    const html = renderToString(<Editor content={doc} className="mine" theme="dark" />);
    expect(html).toContain("Text without ids.");
    expect(html).toContain("satrain-editor-body");
    expect(html).toContain("mine");
    expect(html).toContain('data-satrain-theme="dark"');
    expect(renderToString(<Editor content={doc} ssr="none" />)).not.toContain("Text without ids.");
  });

  it("<Content> reads neither, and the same document is the same page every time", () => {
    const first = renderToString(<Content content={doc} />);
    expect(first).toContain("Pay the rent");
    expect(renderToString(<Content content={doc} />)).toBe(first);
    const ids = [...first.matchAll(/ data-id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("EC-SSR-09 · an ordinary server", () => {
  it("sends the editor itself, not the stand-in", () => {
    const html = renderToString(<Editor content={doc} />);
    expect(html).toContain("data-satrain-ssr");
  });
});
