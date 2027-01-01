import { render, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { Content } from "../src/index.ts";

const page = (latex: string, code: string) => ({
  type: "doc",
  content: [
    { type: "mathBlock", attrs: { latex } },
    { type: "codeBlock", attrs: { language: "js" }, content: [{ type: "text", text: code }] },
  ],
});

it("static content draws its equations and colors its code in the browser, also when it changes", async () => {
  const { container, rerender } = render(<Content content={page("x^2", "let a = 1")} />);
  await waitFor(
    () => {
      expect(container.querySelector("math msup")).not.toBeNull();
      expect(container.querySelector("code .satrain-code-keyword")?.textContent).toBe("let");
    },
    { timeout: 20_000 },
  );
  expect(container.querySelector("pre code")?.textContent).toBe("let a = 1");
  rerender(<Content content={page("\\unknown", "const <b>")} />);
  await waitFor(() => expect(container.querySelector("math")).toBeNull());
  expect(container.querySelector(".satrain-math code")?.textContent).toBe("\\unknown");
  expect(container.querySelector("pre code")?.textContent).toBe("const <b>");
  expect(container.querySelector("pre b")).toBeNull();
});

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

it("EC-MED-33 a sound in a saved page has the editor's player, named in the language of the page", async () => {
  const doc = {
    type: "doc",
    content: [{ type: "audio", attrs: { src: "/a.mp3", name: "a.mp3" } }],
  };
  for (const [lang, name] of [
    ["en", "Play"],
    ["ar", "تشغيل"],
  ] as const) {
    const { container, unmount } = render(<Content content={doc} lang={lang} />);
    expect(container.querySelector("audio")?.hasAttribute("controls")).toBe(true); // without script
    await waitFor(() => expect(container.querySelector(".satrain-player button")).not.toBeNull(), {
      timeout: 20_000,
    });
    expect(container.querySelector(".satrain-player button")?.getAttribute("aria-label")).toBe(
      name,
    );
    expect(container.querySelectorAll(".satrain-player")).toHaveLength(1);
    unmount();
  }
});

it("EC-BID-17 a card in a saved page shows its document, and a wide table can scroll", () => {
  const card = (preset: string, ...content: object[]) => ({
    type: "island",
    attrs: { preset, doc: { type: "doc", content } },
  });
  const cell = { type: "tableCell", content: [p("cell")] };
  const table = { type: "table", content: [{ type: "tableRow", content: [cell] }] };
  const content = {
    type: "doc",
    content: [p("out"), card("comment", p("one <b>"), card('x"><i>', p("deep"))), table],
  };
  const { container } = render(<Content content={content} />);
  const outer = container.querySelector(".satrain-island");
  expect([...(outer?.querySelectorAll("p") ?? [])].map((el) => el.textContent)).toEqual([
    "one <b>",
    "deep",
  ]);
  expect(outer?.querySelector("b, i, .satrain-island__preview")).toBeNull();
  expect(outer?.querySelector(".satrain-editor")?.getAttribute("data-preset")).toBe("comment");
  expect(container.querySelector(".tableWrapper > table td")?.textContent).toBe("cell");
});
