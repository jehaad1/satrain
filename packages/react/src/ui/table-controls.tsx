import type { VirtualElement } from "@floating-ui/dom";
import type { MessageKey, SatrainEditor, TableContext } from "@satrain/core";
import { type ComponentProps, useEffect, useMemo, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { rectOf } from "../geometry/rect.ts";
import { visibleBox } from "../geometry/table-grid.ts";
import { useActiveState, useEditorState } from "../hooks/use-editor-state.ts";
import { alignEntries, runCellChoice } from "../tables/cell-menu.ts";
import { applyCellColor, cellColorEntry } from "../tables/colors.ts";
import type { IconName } from "./icon.tsx";
import { Menu } from "./menu.tsx";
import { Overlay } from "./overlay.tsx";
import { IconButton, Separator } from "./primitives.tsx";

/** One table action (shared by the anchored table tools and the MobileToolbar). */
export interface TableAction {
  readonly id: string;
  readonly icon: IconName;
  /** The picture shows a side: it is turned over where the text runs from the right. */
  readonly mirror?: boolean;
  readonly label: MessageKey;
  readonly run: (e: SatrainEditor) => unknown;
  readonly pressed?: (c: TableContext) => boolean;
  readonly enabled?: (c: TableContext) => boolean;
}

const align = (value: "left" | "center" | "right"): Pick<TableAction, "run" | "pressed"> => ({
  run: (e) => e.commands.setCellAttribute("align", value),
  pressed: (c) => c.align === value,
});

/** The table actions in toolbar order (rows/columns · header/merge/split · alignment · delete). */
// module-state-ok: immutable action table
export const TABLE_ACTION_GROUPS: readonly (readonly TableAction[])[] = [
  [
    {
      id: "rowAbove",
      icon: "row-above",
      label: "table.addRowAbove",
      run: (e) => e.commands.addRowBefore(),
    },
    {
      id: "rowBelow",
      icon: "row-below",
      label: "table.addRowBelow",
      run: (e) => e.commands.addRowAfter(),
    },
    {
      id: "colBefore",
      icon: "column-before",
      mirror: true,
      label: "table.addColumnBefore",
      run: (e) => e.commands.addColumnBefore(),
    },
    {
      id: "colAfter",
      icon: "column-after",
      mirror: true,
      label: "table.addColumnAfter",
      run: (e) => e.commands.addColumnAfter(),
    },
  ],
  [
    {
      id: "delRow",
      icon: "row-delete",
      label: "table.deleteRow",
      run: (e) => e.commands.deleteRow(),
    },
    {
      id: "delCol",
      icon: "column-delete",
      label: "table.deleteColumn",
      run: (e) => e.commands.deleteColumn(),
    },
  ],
  [
    {
      id: "header",
      icon: "header-row",
      label: "table.headerRow",
      run: (e) => e.commands.toggleHeaderRow(),
      pressed: (c) => c.headerRow,
    },
    {
      id: "merge",
      icon: "merge",
      label: "table.merge",
      run: (e) => e.commands.mergeCells(),
      enabled: (c) => c.canMerge,
    },
    {
      id: "split",
      icon: "split",
      label: "table.split",
      run: (e) => e.commands.splitCell(),
      enabled: (c) => c.canSplit,
    },
  ],
  [
    { id: "alignLeft", icon: "align-start", label: "table.alignLeft", ...align("left") },
    { id: "alignCenter", icon: "align-center", label: "table.alignCenter", ...align("center") },
    { id: "alignRight", icon: "align-end", label: "table.alignRight", ...align("right") },
  ],
  [
    {
      id: "delTable",
      icon: "trash",
      label: "table.deleteTable",
      run: (e) => e.commands.deleteTable(),
    },
  ],
];

/** The cell color button and its swatches (the menu takes the focus: `onOpen` lets the bar it stands in stay). */
export function CellColor({
  editor,
  background,
  onOpen,
}: {
  readonly editor: SatrainEditor;
  readonly background: string | null;
  readonly onOpen: (open: boolean) => void;
}): React.JSX.Element {
  const own = useEditorContext().ui?.colors;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const show = (el: HTMLElement | null): void => {
    setAnchor(el);
    onOpen(el !== null);
  };
  const label = editor.t.t("table.cellColor");
  return (
    <>
      <IconButton
        icon="palette"
        label={label}
        tabIndex={-1}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => show(e.currentTarget)}
      />
      {anchor ? (
        <Menu
          open
          anchor={anchor}
          items={[cellColorEntry(editor, background, own)]}
          label={label}
          placement="bottom-start"
          offset={4}
          onDismiss={(reason) => {
            show(null);
            // The button is not a stop of Tab: the cell has the focus again. A press elsewhere says itself where it goes.
            if (reason !== "outside") editor.focus();
          }}
          onSelect={(id) => {
            applyCellColor(editor, id);
            show(null);
            editor.focus();
          }}
        />
      ) : null}
    </>
  );
}

/** The icon of an alignment; cells nobody aligned start where the page starts. */
const alignIcon = (align: "left" | "center" | "right" | null, rtl: boolean): IconName =>
  align === "center"
    ? "align-center"
    : (align ?? (rtl ? "right" : "left")) === "right"
      ? "align-end"
      : "align-start";

/** Cells this close (px) to the top of the table have their toolbar above the table. */
const NEAR_TOP = 180;

/** The union of the selected cells on screen, as something to anchor to; `null` when nothing of it is in sight. */
function selectionAnchor(editor: SatrainEditor): VirtualElement | null {
  if (!editor.isMounted) return null;
  const view = editor.tiptap.view;
  const read = (): DOMRect => {
    let box: { left: number; top: number; right: number; bottom: number } | null = null;
    for (const cell of view.dom.querySelectorAll(".selectedCell")) {
      const r = rectOf(cell);
      box = box
        ? {
            left: Math.min(box.left, r.left),
            top: Math.min(box.top, r.top),
            right: Math.max(box.right, r.right),
            bottom: Math.max(box.bottom, r.bottom),
          }
        : r;
    }
    const table = view.dom.querySelector(".selectedCell")?.closest("table");
    const clip = table ? visibleBox(table) : null;
    if (box && clip) {
      box.left = Math.max(box.left, clip.left);
      box.right = Math.max(box.left, Math.min(box.right, clip.right));
      // Near the top of the table the bar stands above the whole table: over its first rows it would cover the handles
      // of the columns and the header.
      const top = table ? rectOf(table).top : box.top;
      if (top >= clip.top && box.top - top < NEAR_TOP) box.top = top;
    }
    return new DOMRect(
      box?.left ?? 0,
      box?.top ?? 0,
      (box?.right ?? 0) - (box?.left ?? 0),
      (box?.bottom ?? 0) - (box?.top ?? 0),
    );
  };
  return { getBoundingClientRect: read, contextElement: view.dom }; // geometry-ok: hands a rectangle on, measures nothing
}

/**
 * `true` while a button is down outside of the toolbar: over cells that are still being chosen, or a row on its way to
 * another place, it would be in the way.
 */
function usePressed(editor: SatrainEditor): boolean {
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!editor.isMounted) return;
    const win = editor.tiptap.view.dom.ownerDocument.defaultView;
    const down = (e: PointerEvent): void => {
      const on = (el: EventTarget): boolean =>
        el instanceof Element && el.matches(".satrain-table-tools, .satrain-menu");
      if (!e.composedPath().some(on)) setPressed(true);
    };
    const up = (): void => setPressed(false);
    win?.addEventListener("pointerdown", down, true);
    win?.addEventListener("pointerup", up, true);
    win?.addEventListener("pointercancel", up, true);
    win?.addEventListener("blur", up);
    return () => {
      win?.removeEventListener("pointerdown", down, true);
      win?.removeEventListener("pointerup", up, true);
      win?.removeEventListener("pointercancel", up, true);
      win?.removeEventListener("blur", up);
    };
  }, [editor]);
  return pressed;
}

// module-state-ok: immutable action table
const MARKS = [
  ["bold", "bold", "mark.bold", (e: SatrainEditor) => e.commands.toggleBold()],
  ["italic", "italic", "mark.italic", (e: SatrainEditor) => e.commands.toggleItalic()],
  ["underline", "underline", "mark.underline", (e: SatrainEditor) => e.commands.toggleUnderline()],
  ["strike", "strike", "mark.strike", (e: SatrainEditor) => e.commands.toggleStrike()],
] as const satisfies readonly (readonly [
  string,
  IconName,
  MessageKey,
  (e: SatrainEditor) => unknown,
])[];

/**
 * The toolbar of selected cells: text styles, color, alignment, merge or split, clear, and deleting the lines when whole
 * lines are selected. It stands above the cells once they are chosen. With only the caret in a cell there is none: the
 * handles beside the table and the one on the cell have the same actions, and writing stays undisturbed.
 */
export function TableControls(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const ctx = useEditorState(editor, (e) => e.selection.table());
  const ui = useEditorState(editor, (e) => ({ editable: e.isEditable, focused: e.isFocused }));
  const revision = useEditorState(editor, (e) =>
    e.selection.table()?.cellSelection ? e.revision : 0,
  );
  const active = useActiveState();
  const [colorOpen, setColorOpen] = useState(false);
  const [alignAt, setAlignAt] = useState<HTMLElement | null>(null);
  const pressed = usePressed(editor);
  // A press in the text takes the bar away with the menu in it: the menu must not come back with the bar.
  useEffect(() => {
    if (!pressed) return;
    setAlignAt(null);
    setColorOpen(false);
  }, [pressed]);
  const cells = ctx?.cellSelection === true;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another range is another place (revision)
  const anchor = useMemo(() => (cells ? selectionAnchor(editor) : null), [editor, cells, revision]);
  const t = editor.t;
  // A menu takes the focus from the editor, so the toolbar (its anchor) stays while one is open.
  const visible = cells && ui.editable && !pressed && (ui.focused || colorOpen || alignAt !== null);
  const button = (
    id: string,
    icon: IconName,
    label: string,
    run: (el: HTMLElement) => void,
    more: Partial<ComponentProps<typeof IconButton>> = {},
  ): React.JSX.Element => (
    <IconButton
      key={id}
      icon={icon}
      label={label}
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => run(e.currentTarget)}
      {...more}
    />
  );
  const act = (run: () => unknown) => (): void => {
    run();
    editor.focus();
  };
  const rows = ctx?.selectedRows ?? 0;
  const columns = ctx?.selectedColumns ?? 0;
  return (
    <Overlay
      open={visible}
      anchor={anchor}
      className="satrain-bubble satrain-table-tools"
      role="toolbar"
      label={t.t("table.tools")}
      placement="top"
      offset={ctx?.ui.grips ? 18 : 8}
    >
      {MARKS.filter(([id]) => editor.features.has(id)).map(([id, icon, label, run]) =>
        button(
          id,
          icon,
          t.t(label),
          act(() => run(editor)),
          {
            pressed: active.marks.includes(id),
          },
        ),
      )}
      <Separator />
      {ctx?.ui.colors ? (
        <CellColor editor={editor} background={ctx.background} onOpen={setColorOpen} />
      ) : null}
      {button(
        "align",
        alignIcon(ctx?.align ?? null, editor.dir === "rtl"),
        t.t("table.align"),
        setAlignAt,
        { "aria-haspopup": "menu", "aria-expanded": alignAt !== null },
      )}
      {ctx?.canMerge && !ctx.canSplit
        ? button(
            "merge",
            "merge",
            t.t("table.merge"),
            act(() => editor.commands.mergeCells()),
          )
        : null}
      {ctx?.canSplit
        ? button(
            "split",
            "split",
            t.t("table.split"),
            act(() => editor.commands.splitCell()),
          )
        : null}
      <Separator />
      {editor.comments.store && editor.comments.canComment()
        ? button(
            "comment",
            "comment",
            t.t("comment.add"),
            act(() => editor.comments.request()),
            { disabled: editor.selection.range().blank },
          )
        : null}
      {button(
        "clear",
        "eraser",
        t.t("table.clearCells"),
        act(() => editor.commands.clearTableCells()),
      )}
      {rows > 0 && columns > 0
        ? button(
            "delete",
            "trash",
            t.t("table.deleteTable"),
            act(() => editor.commands.deleteTable()),
          )
        : null}
      {rows > 0 && columns === 0
        ? button(
            "delete",
            "trash",
            t.t("table.deleteRows", { count: rows }),
            act(() => editor.commands.deleteRow()),
          )
        : null}
      {columns > 0 && rows === 0
        ? button(
            "delete",
            "trash",
            t.t("table.deleteColumns", { count: columns }),
            act(() => editor.commands.deleteColumn()),
          )
        : null}
      {alignAt ? (
        <Menu
          open
          anchor={alignAt}
          items={alignEntries(editor, ctx?.align ?? null)}
          label={t.t("table.align")}
          placement="bottom-start"
          offset={6}
          onDismiss={(reason) => {
            setAlignAt(null);
            if (reason !== "outside") editor.focus();
          }}
          onSelect={(id) => {
            setAlignAt(null);
            runCellChoice(editor, id);
          }}
        />
      ) : null}
    </Overlay>
  );
}
