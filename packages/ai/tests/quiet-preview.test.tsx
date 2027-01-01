// @vitest-environment jsdom
import { build, createEditor, type SatrainEditor } from "@satrain/core";
import { EditorProvider } from "@satrain/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AgentPanel,
  AIPanel,
  type AIProvider,
  type AIStreamEvent,
  createAIController,
  scriptedProvider,
} from "../src/index.ts";

const OWN = "https://files.example.com/own.png";
const OTHER = "https://other.example.com/p.png?words=secret";
const made: SatrainEditor[] = [];
const roots: Root[] = [];
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; // as-ok: React's test switch
});
afterEach(async () => {
  for (const r of roots.splice(0)) await act(async () => r.unmount());
  for (const e of made.splice(0)) e.destroy();
  document.body.replaceChildren();
});
const tick = (ms = 20): Promise<void> => act(() => new Promise<void>((r) => setTimeout(r, ms)));

function make(): SatrainEditor {
  const e = createEditor({
    preset: "blocks",
    content: build.doc(build.p(build.text("The secret plan.")), {
      type: "image",
      attrs: { src: OWN },
    }),
  });
  made.push(e);
  const el = document.createElement("div");
  document.body.append(el);
  e.mount(el);
  return e;
}
async function draw(editor: SatrainEditor, node: React.ReactNode): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => root.render(<EditorProvider editor={editor}>{node}</EditorProvider>));
}
const answers = (...events: AIStreamEvent[]): AIProvider => ({
  async *stream() {
    yield* events;
  },
});
/** Everything in the panel that a browser fetches by itself. */
const fetched = (panel: string): string[] =>
  [...document.querySelectorAll(`${panel} :is([src], [srcset], [poster])`)].map(
    (el) => el.getAttribute("src") ?? el.getAttribute("poster") ?? el.getAttribute("srcset") ?? "",
  );

async function answer(markdown: string): Promise<void> {
  const editor = make();
  const provider = answers({ type: "text", delta: markdown }, { type: "finish", reason: "stop" });
  const session = createAIController(editor, { provider }).start("summarize");
  await draw(
    editor,
    <AIPanel
      actions={[]}
      onRun={() => undefined}
      editor={editor}
      session={session}
      anchor={document.body}
      onClose={() => undefined}
    />,
  );
  await act(() => session.settled);
  await tick();
}

describe("EC-AIX-39 · a preview of what a model wrote loads nothing from an address it brought", () => {
  it("shows the address of a picture as a link, wherever the picture is", async () => {
    for (const markdown of [
      `Here:\n\n![Chart](${OTHER})`,
      `- ![Chart](${OTHER})`,
      `| a |\n|---|\n| ![Chart](${OTHER}) |`,
      `<img src="${OTHER}" alt="Chart">`,
    ]) {
      await answer(markdown);
      expect(fetched(".satrain-ai-result")).toEqual([]);
      const link = document.body.querySelector(".satrain-ai-result__body a");
      expect(link?.getAttribute("href")).toBe(OTHER);
      expect(link?.textContent).toBe(OTHER);
      expect(document.body.querySelector(".satrain-ai-result__body")?.textContent).toContain(
        "Chart",
      );
      for (const r of roots.splice(0)) await act(async () => r.unmount());
    }
  });

  it("shows a picture that the document has already", async () => {
    await answer(`Again:\n\n![Own](${OWN})`);
    expect(fetched(".satrain-ai-result")).toEqual([OWN]);
  });

  it("does the same with the changes an agent proposes", async () => {
    const editor = make();
    const provider = scriptedProvider([
      {
        toolCalls: [
          {
            name: "insert_blocks",
            args: {
              position: { after: editor.agent.serializeBlocks()[0]?.id },
              markdown: `![Chart](${OTHER})\n\n![Own](${OWN})`,
            },
          },
        ],
      },
      { text: "Done." },
    ]);
    await draw(
      editor,
      <AgentPanel
        editor={editor}
        provider={provider}
        anchor={document.body}
        onClose={() => undefined}
      />,
    );
    const goal = document.querySelector<HTMLTextAreaElement>(".satrain-agent textarea");
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => {
      set?.call(goal, "Add a chart");
      goal?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      goal?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }),
      );
    });
    await tick(50);
    expect(document.querySelectorAll(".satrain-agent__card")).toHaveLength(1);
    expect(fetched(".satrain-agent")).toEqual([OWN]);
    expect(document.body.querySelector(".satrain-agent__card a")?.getAttribute("href")).toBe(OTHER);
  });
});
