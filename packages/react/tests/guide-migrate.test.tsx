import { importBlockNote, type LoadIssue, type SatrainEditor } from "@satrain/core";
import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Editor, type EditorProps } from "../src/index.ts";

async function open(props: EditorProps): Promise<{ editor: SatrainEditor; issues: LoadIssue[] }> {
  let editor: SatrainEditor | undefined;
  const issues: LoadIssue[] = [];
  render(
    <Editor {...props} onLoadIssues={(i) => issues.push(...i)} onReady={(e) => (editor = e)} />,
  );
  await act(() => new Promise<void>((ok) => setTimeout(ok, 150)));
  if (!editor) throw new Error("no editor");
  return { editor, issues };
}
const text = (value: string) => [{ type: "text", text: value, styles: {} }];

describe("docs/guide/migrate.md", () => {
  it("stored BlockNote blocks open with importBlockNote passed in", async () => {
    const blocks = [
      { id: "a", type: "heading", props: { level: 2 }, content: text("Plan") },
      { id: "b", type: "bulletListItem", content: text("first") },
      { id: "c", type: "somethingOfOurs", content: text("kept or named") },
    ];
    const { editor, issues } = await open({
      content: blocks as never,
      contentType: "blocknote",
      importers: { blocknote: importBlockNote },
    });
    expect(editor.getMarkdown().output).toContain("## Plan");
    expect(editor.getMarkdown().output).toMatch(/[-*] first/);
    expect(issues.length, "the unknown block is named").toBeGreaterThan(0);
  });

  it("TipTap JSON opens as it is, and a node Satrain does not know is reported", async () => {
    const { editor, issues } = await open({
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "from TipTap" }] },
          { type: "signatureBox", attrs: { who: "Ada" } },
        ],
      },
    });
    expect(editor.getText()).toContain("from TipTap");
    expect(JSON.stringify(issues)).toContain("signatureBox");
  });

  it('content="# Notes" with contentType="markdown" is a heading', async () => {
    const { editor } = await open({ content: "# Notes", contentType: "markdown" });
    expect(editor.getHTML()).toMatch(/<h1[^>]*>Notes<\/h1>/);
  });
});
