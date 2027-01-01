import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SatrainEditor } from "@satrain/core";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { SVGProps } from "react";
import { afterEach, describe, expect, it } from "vitest";
import * as entry from "../src/index.ts";
import {
  availableItems,
  Editor,
  type EditorComponents,
  type EditorIcons,
  type EditorUI,
  ICON_PATHS,
  Icon,
  IconsContext,
  useEditorContext,
  useEditorUI,
} from "../src/index.ts";

const doc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }],
};
const Mine = (props: SVGProps<SVGSVGElement>): React.JSX.Element => (
  <svg data-testid="mine" {...props}>
    <title>mine</title>
  </svg>
);

afterEach(cleanup);

describe("EC-PRM-04 icons of the host", () => {
  it("a component, a path and a path with a filled part take the place of the drawing", () => {
    const icons: EditorIcons = { trash: Mine, plus: "M1 1h2", undo: "M1 1h2|M4 4h2v2z" };
    const { container } = render(
      <IconsContext.Provider value={icons}>
        <Icon name="trash" className="big" />
        <Icon name="plus" />
        <Icon name="undo" mirror />
        <Icon name="bold" />
      </IconsContext.Provider>,
    );
    const mine = screen.getByTestId("mine");
    expect(mine.getAttribute("class")).toBe("satrain-icon big");
    expect(mine.getAttribute("aria-hidden")).toBe("true");
    const [, plus, undo, bold] = container.querySelectorAll("svg");
    expect([...(plus?.querySelectorAll("path") ?? [])].map((p) => p.getAttribute("d"))).toEqual([
      "M1 1h2",
    ]);
    expect(undo?.hasAttribute("data-mirror")).toBe(true);
    expect(undo?.querySelector("path[fill]")?.getAttribute("d")).toBe("M4 4h2v2z");
    expect(bold?.querySelector("path")?.getAttribute("d")).toBe(ICON_PATHS.bold);
  });

  it("they stand in the toolbar of an editor", async () => {
    render(<Editor preset="article" toolbar={["bold", "italic"]} icons={{ bold: Mine }} />);
    const bold = await screen.findByRole("button", { name: /bold/i });
    await waitFor(() => expect(bold.querySelector("[data-testid=mine]")).toBeTruthy());
    const italic = screen.getByRole("button", { name: /italic/i });
    expect(italic.querySelector("path")?.getAttribute("d")).toBe(ICON_PATHS.italic);
  });

  it.each(["icons.md", "ar/icons.md"])("the guide %s names every icon, and no other", (file) => {
    const guide = readFileSync(join(import.meta.dirname, "../../../docs/guide", file), "utf8");
    const names = guide.slice(guide.indexOf("- "), guide.indexOf("`EditorIcons` "));
    const listed = new Set(
      [...names.split("\n## ")[1]!.matchAll(/`([a-z\d-]+)`/g)]
        .map((m) => m[1] ?? "")
        .filter((n) => !/^(ai|field)-/.test(n)),
    );
    expect([...listed].sort()).toEqual(Object.keys(ICON_PATHS).sort());
  });
});

describe("EC-PRM-05 parts of the host", () => {
  const PARTS = {
    Toolbar: true,
    StatusBar: true,
    FindBar: true,
    BubbleToolbar: true,
    MobileToolbar: true,
    LinkPopover: true,
    SlashMenu: true,
    InlineMenu: true,
    BlockHandle: true,
    BlockMenu: true,
    BlockTools: true,
    ColumnLine: true,
    TableControls: true,
    TableGrips: true,
    MediaControls: true,
    UploadTray: true,
    UrlPasteMenu: true,
    UrlPrompt: true,
    Together: true,
    CommentsButton: true,
    CommentPopover: true,
    ThreadPopover: true,
    BlockThreads: true,
    Notices: true,
    CommandPalette: true,
    ShortcutsDialog: true,
  } satisfies Record<keyof EditorComponents, true>;

  it("every built-in part is exported under its name, and named in the guide", () => {
    const guide = readFileSync(join(import.meta.dirname, "../../../docs/guide/icons.md"), "utf8");
    for (const name of Object.keys(PARTS)) {
      expect(entry, name).toHaveProperty(name);
      expect(guide, name).toContain(`\`${name}\``);
    }
  });

  it("a part can be a frame around the built-in one, and null leaves one out", async () => {
    const { container } = render(
      <Editor
        content={doc}
        statusBar
        toolbar
        components={{
          StatusBar: () => (
            <footer data-testid="frame">
              <entry.StatusBar />
            </footer>
          ),
          Toolbar: null,
          BlockHandle: null,
        }}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("frame").querySelector(".satrain-status")).toBeTruthy(),
    );
    expect(container.querySelector(".satrain-toolbar")).toBeNull();
  });
});

describe("EC-PRM-06 rows that a component inside brings", () => {
  const OWN: EditorUI = { slash: { add: [{ id: "host", title: "Host", run: () => true }] } };
  const PART: EditorUI = { slash: { add: [{ id: "today", title: "Today", run: () => true }] } };
  let ids: readonly string[] = [];
  let editor: SatrainEditor | undefined;
  function Look(): null {
    const { ui } = useEditorContext();
    if (editor) ids = availableItems(editor, ui?.slash).map((i) => i.id);
    return null;
  }
  function Today(): null {
    useEditorUI(PART);
    return null;
  }

  it("are there while it is, next to the host's own", async () => {
    const page = (on: boolean): React.JSX.Element => (
      <Editor content={doc} ui={OWN} onReady={(e) => (editor = e)}>
        {on ? <Today /> : null}
        <Look />
      </Editor>
    );
    const { rerender } = render(page(false));
    await waitFor(() => expect(editor).toBeDefined());
    act(() => rerender(page(true)));
    await waitFor(() => expect(ids).toEqual(expect.arrayContaining(["host", "today"])));
    act(() => rerender(page(false)));
    await waitFor(() => expect(ids).not.toContain("today"));
    expect(ids).toContain("host");
  });
});
