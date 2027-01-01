import { useEffect, useRef } from "react";
import type { Field, Row } from "../../model.ts";
import type { CellRange } from "../../view/cell-range.ts";
import { CELLS_MIME, unpackCells } from "../../view/clipboard.ts";
import { saveInView } from "../../view/saves.ts";
import type { useRowActions } from "./actions.ts";

/** Options of {@link useClipboard}. */
export interface ClipboardOptions {
  readonly actions: ReturnType<typeof useRowActions>;
  readonly editable: boolean;
  readonly picked: readonly Row[];
  readonly range: CellRange;
  readonly rows: readonly Row[];
  readonly fields: readonly Field[];
  readonly clear: () => void;
  readonly onPasted: (range: CellRange) => void;
  /** Send files into a cell; `null` when the editor takes none. */
  readonly attach: ((row: Row, field: Field, files: readonly File[]) => void) | null;
}

type Handlers = Pick<
  React.DOMAttributes<HTMLElement>,
  "onCopy" | "onCut" | "onPaste" | "onDragOver" | "onDragLeave" | "onDrop"
>;

const inInput = (e: { readonly target: EventTarget }): boolean =>
  (e.target as HTMLElement).closest("input,textarea") !== null; // as-ok: DOM event target

/** Copy, cut and paste of the selected cells, and files pasted into or dropped on a cell that holds files. */
export function useClipboard(scroller: HTMLElement | null, o: ClipboardOptions): Handlers {
  const over = useRef<Element | null>(null);
  const mark = (cell: Element | null): void => {
    if (over.current === cell) return;
    over.current?.removeAttribute("data-over");
    cell?.setAttribute("data-over", "");
    over.current = cell;
  };
  /** The cell for files under an event, with its row and field. */
  const target = (e: React.DragEvent<HTMLElement>): Element | null =>
    o.attach && o.editable && e.dataTransfer.types.includes("Files")
      ? (e.target as HTMLElement).closest('[data-cell][data-type="files"]') // as-ok: DOM event target
      : null;
  const cells = {
    copy: (data: DataTransfer): void => o.actions.copyTo(data, o.picked, o.range),
    cut: (data: DataTransfer): void => {
      cells.copy(data);
      o.clear();
    },
    paste: (data: DataTransfer): void => {
      const [row, field] = [o.rows[o.range.top], o.fields[o.range.left]];
      if (data.files.length > 0 && row && field?.type === "files" && o.attach) {
        o.attach(row, field, [...data.files]);
        return;
      }
      const from = unpackCells(data.getData(CELLS_MIME)) ?? data.getData("text/plain");
      saveInView(
        o.actions.paste(from, o.range).then((r) => {
          if (r) o.onPasted(r);
        }),
      );
    },
  };
  const on =
    (type: keyof typeof cells) =>
    (e: React.ClipboardEvent<HTMLElement>): void => {
      if (inInput(e) || (type === "paste" && !o.editable)) return;
      e.preventDefault();
      cells[type](e.clipboardData);
    };
  const latest = useRef({ cells, editable: o.editable });
  latest.current = { cells, editable: o.editable };
  // Firefox sends these events to where text is selected, not to the cell with the focus: to the page, or into the text
  // around the database, which would take them for its own.
  useEffect(() => {
    if (!scroller) return;
    const doc = scroller.ownerDocument;
    const elsewhere = (e: ClipboardEvent): void => {
      const type = e.type as keyof typeof cells; // as-ok: the three names below
      const root = scroller.getRootNode() as Document | ShadowRoot; // as-ok: the element is in a page
      const cell = root.activeElement;
      if (!e.clipboardData || e.composedPath().includes(scroller)) return;
      if (!cell?.matches("[data-cell]") || !scroller.contains(cell)) return;
      if (type === "paste" && !latest.current.editable) return;
      e.preventDefault();
      e.stopPropagation();
      latest.current.cells[type](e.clipboardData);
    };
    for (const type of ["copy", "cut", "paste"] as const)
      doc.addEventListener(type, elsewhere, true);
    return () => {
      for (const type of ["copy", "cut", "paste"] as const)
        doc.removeEventListener(type, elsewhere, true);
    };
  }, [scroller]);
  return {
    onCopy: on("copy"),
    onCut: on("cut"),
    onPaste: on("paste"),
    onDragOver: (e) => {
      const cell = target(e);
      mark(cell);
      if (!cell) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "copy";
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) mark(null); // as-ok: DOM event target
    },
    onDrop: (e) => {
      const cell = target(e);
      mark(null);
      const [at, col] = (cell?.getAttribute("data-cell") ?? "").split(":").map(Number);
      const row = o.rows[at ?? -1];
      const field = o.fields[col ?? -1];
      if (!cell || !row || !field) return;
      e.preventDefault();
      e.stopPropagation();
      o.attach?.(row, field, [...e.dataTransfer.files]);
    },
  };
}
