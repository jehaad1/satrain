// @vitest-environment jsdom
import { applyOperations, asBlockId, build, type SatrainEditor } from "@satrain/core";
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "../../react/src/index.ts";
import {
  AIAssistant,
  AIToolbarButton,
  defineAgentTool,
  openRouter,
  scriptedProvider,
} from "../src/index.ts";
import { createAiProxy } from "../src/server.ts";
import { chunk, DONE, finish, sseResponse } from "./mock-sse.ts";

const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };
const page = build.doc(build.p(build.text("We saw teh cat on the mat today.")));
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
const wait = (ms = 100): Promise<void> => act(() => new Promise<void>((ok) => setTimeout(ok, ms)));
const shown = (): string => document.body.textContent ?? "";

async function open(children: React.ReactNode, strict = false): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  const element = (
    <Editor preset="blocks" content={page} onReady={(e) => (editor = e)}>
      {children}
    </Editor>
  );
  await act(async () => root.render(strict ? <StrictMode>{element}</StrictMode> : element));
  await wait(300);
  if (!editor) throw new Error("no editor");
  return editor;
}
const chord = async (editor: SatrainEditor, key: string, shiftKey = false): Promise<void> => {
  await act(async () => {
    editor.focus();
    editor.tiptap.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: shiftKey ? key.toUpperCase() : key,
        code: `Key${key.toUpperCase()}`,
        shiftKey,
        bubbles: true,
        cancelable: true,
        ...mod,
      }),
    );
  });
  await wait(400);
};
const press = async (name: RegExp): Promise<void> => {
  const found = [...document.body.querySelectorAll<HTMLElement>("button, [role=option]")].find(
    (b) => name.test(b.getAttribute("aria-label") ?? b.textContent ?? ""),
  );
  if (!found) throw new Error(`no ${name} in: ${shown()}`);
  await act(async () => found.click());
  await wait(300);
};

describe("docs/guide/ai.md · add the assistant", () => {
  it("the page and the route of the guide: Mod+J, an answer, one undo, and no key in the browser", async () => {
    const toBrowser: string[] = [];
    const POST = createAiProxy({
      apiKey: () => "sk-or-secret",
      authenticate: async (req) =>
        req.headers.get("authorization") === "Bearer t" ? { userId: "u" } : null,
      allowedModels: ["<model>"],
      rateLimit: { limit: 30, windowMs: 60_000 },
    });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url !== "/api/ai")
        return sseResponse(chunk({ content: "A cat sat." }) + finish("stop") + DONE);
      toBrowser.push(JSON.stringify(init));
      return POST(new Request("https://app.test/api/ai", { ...init, signal: null }));
    });
    const provider = openRouter({
      endpoint: "/api/ai",
      getAuthToken: async () => "t",
      models: { default: "<model>" },
    });
    const editor = await open(
      <AIAssistant provider={provider} ghost={false}>
        <AIToolbarButton />
      </AIAssistant>,
    );
    await act(async () => editor.selection.set(1, editor.tiptap.state.doc.content.size - 1));
    await chord(editor, "j");
    for (const word of [/rewrite|improve/i, /shorter|shorten/i, /translate/i])
      expect(shown()).toMatch(word);
    await press(/shorten|shorter/i);
    await wait(400);
    expect(shown()).toContain("A cat sat.");
    expect(editor.getText()).toContain("on the mat");
    await press(/^(replace|accept|keep|apply)/i);
    expect(editor.getText().trim()).toBe("A cat sat.");
    await act(async () => void editor.commands.undo());
    expect(editor.getText()).toContain("on the mat");
    expect(toBrowser.join()).not.toContain("sk-or-secret");
  });

  it("Mod+Shift+J opens the agent", async () => {
    const editor = await open(<AIAssistant provider={scriptedProvider([])} ghost={false} />);
    await chord(editor, "j", true);
    expect(document.body.querySelector("[role=dialog]")?.textContent).toMatch(/agent|assistant/i);
  });

  it("a suggestion appears after a pause, Tab accepts it, and ghost={false} asks for none", async () => {
    const provider = scriptedProvider([{ text: " and went home" }]);
    const editor = await open(<AIAssistant provider={provider} />, true);
    await act(async () => {
      editor.focus();
      editor.selection.set(editor.tiptap.state.doc.content.size - 1);
      editor.tiptap.view.dispatch(editor.tiptap.state.tr.insertText(" It was warm"));
    });
    await wait(1500);
    expect(shown()).toContain("and went home");
    expect(editor.getText()).not.toContain("and went home");
    await act(async () => {
      editor.tiptap.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );
    });
    expect(editor.getText()).toContain("and went home");

    await act(async () => root.unmount());
    root = createRoot(document.body.appendChild(document.createElement("div")));
    const quiet = scriptedProvider([{ text: " never" }]);
    const other = await open(<AIAssistant provider={quiet} ghost={false} />);
    await act(async () => {
      other.focus();
      other.selection.set(other.tiptap.state.doc.content.size - 1);
      other.tiptap.view.dispatch(other.tiptap.state.tr.insertText(" It was warm"));
    });
    await wait(1500);
    expect(quiet.requests).toHaveLength(0);
  });
});

describe("docs/guide/ai.md · tools and operations", () => {
  const found = vi.fn(async (query: string) => [query]);
  const search = defineAgentTool({
    name: "search_pages",
    label: "Searching your pages",
    description: "Find pages by their title.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
    run: async (args) => {
      const { query } = args as { query: string }; // as-ok: the sample of the guide
      return { ok: true, pages: await found(query) };
    },
  });
  const turns = () =>
    scriptedProvider([
      { toolCalls: [{ name: "search_pages", args: { query: "cats" } }] },
      { toolCalls: [{ name: "replace_text", args: { find: "teh", replace: "the" } }] },
      { text: "Done." },
    ]);
  const ask = async (editor: SatrainEditor): Promise<void> => {
    await chord(editor, "j", true);
    const field = document.body.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      "[role=dialog] textarea, [role=dialog] input",
    );
    if (!field) throw new Error(`no field in: ${shown()}`);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set;
      setter?.call(field, "fix the spelling");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      field.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...mod }),
      );
    });
    await wait(800);
  };

  it("the tool of the guide runs, and the change waits until the person accepts it", async () => {
    const editor = await open(
      <AIAssistant provider={turns()} ghost={false} agent={{ tools: [search] }} />,
    );
    await ask(editor);
    expect(found).toHaveBeenCalledWith("cats");
    expect(editor.getText()).toContain("teh");
    await press(/accept all|apply all|^accept|^apply/i);
    expect(editor.getText()).toContain("saw the cat");
    await act(async () => void editor.commands.undo());
    expect(editor.getText()).toContain("teh");
  });

  it("autoApply applies at once", async () => {
    const editor = await open(
      <AIAssistant provider={turns()} ghost={false} agent={{ tools: [search], autoApply: true }} />,
    );
    await ask(editor);
    expect(editor.getText()).toContain("saw the cat");
  });

  const operations = [
    { op: "replace_text", find: "teh", replace: "the" },
    { op: "insert_blocks", position: { endOf: "doc" }, markdown: "## Next steps" },
  ] as const;

  it("operations apply all or none, in the editor and on a server", async () => {
    const editor = await open(null);
    const gone = asBlockId("nosuchblock1");
    if (!gone) throw new Error("not an id");
    const bad = editor.agent.applyOperations([...operations, { op: "delete_blocks", ids: [gone] }]);
    expect(bad.committed).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(editor.getText()).toContain("teh");
    expect(editor.getText()).not.toContain("Next steps");
    let committed = false;
    await act(async () => {
      committed = editor.agent.applyOperations(operations).committed;
    });
    expect(committed).toBe(true);
    expect(editor.getMarkdown().output).toContain("## Next steps");
    expect(editor.agent.prompt()).toContain("replace_text");
    expect(JSON.stringify(editor.agent.operationSchemas())).toContain("insert_blocks");
    expect(JSON.stringify(editor.agent.manifest())).toContain("heading");

    const { json, report } = applyOperations(page, [operations[0]]);
    expect(report.committed).toBe(true);
    expect(JSON.stringify(json)).toContain("saw the cat");
  });
});
