// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Editor } from "../../react/src/index.ts";
import {
  AIAssistant,
  type AIRequest,
  createAIController,
  scriptedProvider,
  useAI,
} from "../src/index.ts";
import { noArrivals, showArriving } from "../src/ui/arriving.ts";
import { looksFor } from "../src/ui/ask-rows.ts";

const roots: Root[] = [];
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; // as-ok: React's test switch
});
afterEach(async () => {
  for (const r of roots.splice(0)) await act(async () => r.unmount());
  document.body.replaceChildren();
});
const tick = (ms = 10): Promise<void> => new Promise((r) => setTimeout(r, ms));

let ai: ReturnType<typeof useAI> | null = null;
function Grab(): null {
  ai = useAI();
  return null;
}
async function page(
  answers: readonly string[],
  locale = "en",
): Promise<{ editor: SatrainEditor; requests: AIRequest[] }> {
  const provider = scriptedProvider(answers.map((text) => ({ text })));
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  roots.push(root);
  let editor: SatrainEditor | null = null;
  await act(async () =>
    root.render(
      <Editor
        preset="blocks"
        locale={locale}
        content={build.doc(build.p(build.text("The cat sat.")))}
        onReady={(e) => {
          editor = e;
        }}
      >
        <AIAssistant provider={provider} ghost={false}>
          <Grab />
        </AIAssistant>
      </Editor>,
    ),
  );
  await act(() => tick(20));
  const e = editor as SatrainEditor | null; // as-ok: set in the callback above
  if (!e) throw new Error("no editor");
  return { editor: e, requests: provider.requests };
}
const field = (): HTMLTextAreaElement => {
  const el = document.querySelector<HTMLTextAreaElement>(".satrain-ai textarea");
  if (!el) throw new Error("no field");
  return el;
};
async function type(text: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
      field(),
      text,
    );
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function press(key: string): Promise<void> {
  await act(async () => {
    field().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
  await act(() => tick());
}
const rows = (): (string | null)[] =>
  [...document.querySelectorAll("[role=option] .satrain-menu-label")].map((x) => x.textContent);
const marked = (): string | null | undefined =>
  document.body.querySelector("[role=option][aria-selected=true] .satrain-menu-label")?.textContent;
const last = (requests: readonly AIRequest[]) => requests.at(-1)?.messages ?? [];
async function ask(e: SatrainEditor, from = 1, to = 13): Promise<void> {
  await act(async () => {
    e.selection.set(from, to);
    ai?.openMenu();
  });
}

describe("EC-AI-19 · one field to ask in", () => {
  it("Enter sends what was typed, for the selected words", async () => {
    const { editor, requests } = await page(["A dog."]);
    await ask(editor);
    await type("make it about a dog");
    expect(rows()).toEqual([]);
    await press("Enter");
    expect(last(requests)[1]?.content).toMatch(/The cat sat\.[\s\S]*Request: make it about a dog/);
    expect(document.body.querySelector(".satrain-ai-result__title")?.textContent).toBe(
      "make it about a dog",
    );
  });

  it("the letters find an action, and its values are asked for in the same field", async () => {
    const { editor, requests } = await page(["Dear cat."]);
    await ask(editor);
    expect(marked()).toBe("Rewrite");
    await type("to");
    expect(rows()).toEqual(["Change tone", "Ask AI: “to”"]);
    await press("Enter");
    expect(field().value).toBe("");
    expect(rows()).toContain("Friendly");
    await type("fr");
    await press("Enter");
    expect(last(requests)[1]?.content).toContain("in a friendly tone");
  });

  it("a language that is not in the list can be written; Backspace goes back to the actions", async () => {
    const { editor, requests } = await page(["Gatto."]);
    await ask(editor);
    await type("translate");
    await press("Enter");
    await press("Backspace");
    expect(rows()).toContain("Rewrite");
    await type("translate");
    await press("Enter");
    await type("Italian");
    expect(rows()).toEqual(["Use “Italian”"]);
    await press("Enter");
    expect(last(requests)[1]?.content).toContain("into Italian");
  });

  it("the arrows go around the rows, and Shift+Enter or an unfinished word sends nothing", async () => {
    const { editor, requests } = await page([]);
    await ask(editor);
    await press("ArrowDown");
    expect(marked()).toBe("Make shorter");
    await press("ArrowUp");
    await press("ArrowUp");
    expect(marked()).toBe("AI agent");
    await type("كتابة");
    await act(async () => {
      field().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true }),
      );
      field().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, shiftKey: true }),
      );
    });
    expect(requests).toEqual([]);
  });

  it("in Arabic the values are in Arabic, and the model still gets them in English", async () => {
    const { editor, requests } = await page(["قطة"], "ar");
    await ask(editor);
    await type("تر");
    expect(rows()[0]).toBe("ترجمة");
    await press("Enter");
    expect(rows()).toContain("العربية");
    await type("عرب");
    await press("Enter");
    expect(last(requests)[1]?.content).toContain("into Arabic");
  });

  it("finds words by how they begin, and inside only from three letters on", () => {
    expect(looksFor("t", "Change tone")).toBe(true);
    expect(looksFor("n", "Change tone")).toBe(false);
    expect(looksFor("on", "Change tone")).toBe(false);
    expect(looksFor("hang", "Change tone")).toBe(true);
    expect(looksFor("ذك", "وكيل الذكاء")).toBe(true);
  });
});

describe("EC-AI-09 · the next wish about an answer", () => {
  it("the model sees its answer and the wish, and one undo takes the last answer back", async () => {
    const { editor, requests } = await page(["The dog sat down.", "A dog."]);
    editor.selection.set(1, 13);
    const s = createAIController(editor, {
      provider: { stream: (r, c) => scripted(r, c) },
    }).start("rewrite");
    const provider = scriptedProvider([{ text: "The dog sat down." }, { text: "A dog." }]);
    function scripted(...a: Parameters<typeof provider.stream>) {
      requests.push(a[0]);
      return provider.stream(...a);
    }
    s.refine("too early"); // there is no answer yet
    await s.settled;
    expect(s.state.getSnapshot().text).toBe("The dog sat down.");
    s.refine("shorter");
    await s.settled;
    expect(s.state.getSnapshot().text).toBe("A dog.");
    expect(last(requests).map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(last(requests)[2]?.content).toBe("The dog sat down.");
    expect(last(requests)[3]?.content).toContain("shorter");
    expect(s.commit().ok).toBe(true);
    expect(editor.getText()).toContain("A dog.");
    editor.commands.undo();
    expect(editor.getText()).toContain("The cat sat.");
  });

  it("the words glow once they are in the page, and the glow goes", async () => {
    const { editor } = await page(["A dog."]);
    await ask(editor);
    await press("Enter");
    await act(() => tick(30));
    await act(async () => document.querySelector<HTMLElement>("[data-answer]")?.click());
    expect(editor.getText()).toContain("A dog.");
    expect(editor.flags.get("ai-fresh")).toHaveLength(1);
    expect(editor.flags.get("ai-working")).toEqual([]);
    await act(() => tick(1500));
    expect(editor.flags.get("ai-fresh")).toEqual([]);
  });
});

describe("EC-AI-10 · words fade in as they come", () => {
  const box = (html: string): HTMLElement =>
    new DOMParser().parseFromString(html, "text/html").body;
  const words = (el: HTMLElement): (string | null)[] =>
    [...el.querySelectorAll(".satrain-ai-word")].map((w) => w.textContent);

  it("only what is new is wrapped, across marks, and no letter changes", () => {
    const seen = noArrivals();
    showArriving(box("<p>One</p>"), seen, 0);
    const later = box("<p>One <b>two</b> three</p>");
    showArriving(later, seen, 1000);
    expect(words(later)).toEqual([" ", "two", " three"]);
    expect(later.textContent).toBe("One two three");
  });
  it("a word on its way goes on where it was when the block is drawn again", () => {
    const seen = noArrivals();
    showArriving(box("<p>One</p>"), seen, 1000);
    const next = box("<p>One two</p>");
    showArriving(next, seen, 1100);
    expect(words(next)).toEqual(["One", " two"]);
    expect(next.querySelector<HTMLElement>(".satrain-ai-word")?.style.animationDelay).toBe(
      "-100ms",
    );
  });
  it("code and equations stay whole", () => {
    const code = box("<pre>let a = 1</pre>");
    showArriving(code, noArrivals(), 0);
    expect(words(code)).toEqual([]);
  });
});
