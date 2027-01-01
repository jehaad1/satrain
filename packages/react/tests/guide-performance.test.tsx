import {
  agentService,
  build,
  builtinFeatureList,
  journalService,
  LOCALES,
  memoryKeyValue,
  type SatrainEditor,
  searchService,
  sortService,
} from "@satrain/core";
import { comment } from "@satrain/core/profiles";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LazyEditor, useEditor, useEditorState } from "../src/index.ts";
import { Editor } from "../src/lean.ts";
import { ArticleEditor } from "../src/profiles.tsx";

const wait = (ms = 150): Promise<void> => act(() => new Promise<void>((ok) => setTimeout(ok, ms)));
const page = (...lines: string[]) => build.doc(...lines.map((l) => build.p(build.text(l))));
function held(): { editor: () => SatrainEditor; onReady: (e: SatrainEditor) => void } {
  let editor: SatrainEditor | undefined;
  return {
    onReady: (e) => (editor = e),
    editor: () => {
      if (!editor) throw new Error("no editor");
      return editor;
    },
  };
}

describe("docs/guide/performance.md", () => {
  it("LazyEditor types the key that opened it and commits once, only after a change", async () => {
    // jsdom has no hit testing; the click has no place to put the caret.
    document.elementFromPoint = () => null;
    const commits: string[] = [];
    const h = held();
    render(
      <>
        <LazyEditor
          label="Note"
          content={page("kept")}
          onCommit={(json) => commits.push(JSON.stringify(json))}
          onReady={h.onReady}
        />
        <button type="button">away</button>
      </>,
    );
    const note = () => screen.getByRole("textbox", { name: "Note" });
    const away = () => screen.getByRole("button", { name: "away" });
    fireEvent.click(note());
    await wait();
    await act(async () => away().focus());
    await wait();
    expect(commits, "nothing changed").toEqual([]);

    fireEvent.keyDown(note(), { key: "Z" });
    await wait();
    expect(h.editor().getText()).toBe("keptZ");
    await act(async () => away().focus());
    await wait();
    expect(commits).toHaveLength(1);
    expect(commits[0]).toContain("keptZ");
    expect(document.body.textContent).toContain("keptZ");
  });

  it("a small editor gets find, recovery, the agent, sorting and Arabic when asked", async () => {
    const store = memoryKeyValue();
    const h = held();
    render(
      <ArticleEditor
        locale={LOCALES.ar}
        services={{
          search: searchService,
          journal: journalService,
          agent: agentService,
          sort: sortService,
        }}
        journal={{ store, docId: "doc-1" }}
        content={page("pear", "apple")}
        onReady={h.onReady}
      />,
    );
    await wait();
    const editor = h.editor();
    expect(editor.locale).toBe("ar");
    expect(editor.search.setQuery({ term: "pear" }).total).toBe(1);
    expect(editor.agent).toBeDefined();
    await act(async () => void editor.blocks.sort("doc"));
    expect(editor.getText()).toMatch(/^apple\s+pear/);
    await wait(2500);
    expect(await store.list?.("")).not.toEqual([]);
  });

  it("the lean editor with the table taken from the list can hold a table", async () => {
    const table = builtinFeatureList.filter((feature) => feature.id === "table");
    const catalogue = [...comment.catalogue, ...table];
    const h = held();
    render(
      <Editor {...comment} catalogue={catalogue} features={{ table: true }} onReady={h.onReady} />,
    );
    await wait();
    await act(async () => void h.editor().commands.insertTable({ rows: 2, cols: 2 }));
    await wait();
    expect(document.body.querySelectorAll(".satrain-root td, .satrain-root th")).toHaveLength(4);
  });

  it("a selector shows a part of the editor, and metrics answers", async () => {
    function Words(): React.JSX.Element {
      const words = useEditorState(useEditor(), (editor) => editor.stats().words);
      return <output>{words}</output>;
    }
    const h = held();
    const { Editor: Full } = await import("../src/index.ts");
    render(
      <Full preset="blocks" content={page("one two")} onReady={h.onReady}>
        <Words />
      </Full>,
    );
    await wait();
    const shown = () => document.body.querySelector("output")?.textContent;
    expect(shown()).toBe("2");
    await act(async () => h.editor().setContent("one two three", { contentType: "markdown" }));
    await wait();
    expect(shown()).toBe("3");
    const { readyMs, blocks, lastTransactionMs } = h.editor().diagnostics.metrics();
    expect([readyMs, blocks, lastTransactionMs].map((n) => typeof n)).toEqual([
      "number",
      "number",
      "number",
    ]);
    expect(performance.getEntriesByType("mark").some((m) => m.name.startsWith("satrain:"))).toBe(
      true,
    );
  });
});
