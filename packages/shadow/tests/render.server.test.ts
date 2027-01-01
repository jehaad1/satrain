import { renderToString } from "@shadow-js/web/server";
import { expect, it, vi } from "vitest";
import { HeadlessEditor } from "../src/headless.ts";
import { Content, Editor } from "../src/server.ts";

it("EC-SEC-03 renders an inert document without a DOM or editor", () => {
  const content = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "<مرحبا>",
            marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
          },
        ],
      },
    ],
  };
  const receive = vi.fn();
  const draw = () =>
    renderToString(() => [
      Content({ content, dir: "rtl" }),
      Editor({ content, locale: "ar", editor: receive }),
      HeadlessEditor({ editor: receive }),
    ]);
  const html = draw();
  expect(html).toBe(draw());
  expect(html.match(/&lt;مرحبا&gt;/g)).toHaveLength(2);
  expect(html).toContain('dir="rtl"');
  expect(html).not.toMatch(/javascript:|contenteditable/);
  expect(receive).not.toHaveBeenCalled();
});
