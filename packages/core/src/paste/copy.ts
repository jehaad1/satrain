import { leafText } from "../io/text.ts";
import { serializeFragment } from "../io/to-html.ts";
import {
  type EditorState,
  type EditorView,
  Fragment,
  type ProseMark,
  type Selection,
  Slice,
} from "../kernel/index.ts";
import { joinAt } from "../placement/join.ts";
import { SATRAIN_MIME, type SatrainClipboard } from "./mime.ts";

/** What is selected; some cells of a table are a smaller table, for bare rows are only words anywhere else (EC-CPY-05). */
function inTable(selection: Selection): Slice {
  const slice = selection.content();
  if (slice.content.firstChild?.type.spec["tableRole"] !== "row") return slice;
  const { $from } = selection;
  let depth = $from.depth;
  while (depth > 0 && $from.node(depth).type.spec["tableRole"] !== "table") depth--;
  const table = $from.node(depth);
  return new Slice(
    Fragment.from(table.type.create({ ...table.attrs, id: null }, slice.content)),
    slice.openStart,
    slice.openEnd,
  );
}

/** The slice a copy/cut of the current selection puts on the clipboard (`null` = nothing to copy). */
export function copySlice(state: EditorState, emptySelection: "none" | "block"): Slice | null {
  const { selection } = state;
  if (!selection.empty) return inTable(selection);
  if (emptySelection !== "block") return null;
  const { $from } = selection;
  return $from.depth === 0 ? null : state.doc.slice($from.before(), $from.after());
}

/** The plain text of a mark that reads as other words (a labeled due chip: "Tue, 5 PM", not "@tue 5pm"). */
function markText(mark: ProseMark): string | null {
  const own: unknown = mark.type.spec["satrainText"];
  return typeof own === "function" ? String(own(mark)) : null;
}

/**
 * Plain-text rendering of a slice: a blank line between blocks (`between`), one line per list item, a tab between the
 * cells of a row, hard breaks as newlines, and what a mention, a file or a formula says ({@link leafText}). A run of a mark with `spec.satrainText` reads as that text once.
 */
export function sliceText(slice: Slice, between = "\n\n"): string {
  const { content } = slice;
  let text = "";
  let first = true;
  let last: ProseMark | null = null;
  let gap = between;
  let listed = false;
  content.nodesBetween(0, content.size, (node, _pos, parent, index) => {
    const role: unknown = node.type.spec["tableRole"];
    const item = node.type.name.endsWith("Item");
    if (index > 0 && (item || role === "row")) gap = "\n";
    else if (index > 0 && (role === "cell" || role === "header_cell")) gap = "\t";
    else if (item && listed) gap = "\n";
    else if (index === 0 && !parent) listed = false;
    let piece = node.isLeaf && !node.isText ? leafText(node) : "";
    let own: ProseMark | null = null;
    if (node.isText) {
      own = node.marks.find((m) => markText(m) !== null) ?? null;
      piece = own ? (last && own.eq(last) ? "" : (markText(own) ?? "")) : (node.text ?? "");
    }
    last = own;
    if (node.isBlock && ((node.isLeaf && piece) || node.isTextblock)) {
      if (first) first = false;
      else text += gap;
      gap = between;
      listed = parent?.type.name.endsWith("Item") === true;
    }
    text += piece;
  });
  return text;
}

/** Write the three flavors (Satrain JSON, HTML, plain text) to a `DataTransfer` (EC-CPY-01/02). */
export function writeClipboard(
  dt: DataTransfer,
  slice: Slice,
  meta: { readonly source: string; readonly cut: boolean },
): void {
  const satrain: SatrainClipboard = {
    format: "satrain-slice",
    version: 1,
    source: meta.source,
    cut: meta.cut,
    slice: slice.toJSON(),
  };
  dt.clearData();
  dt.setData(SATRAIN_MIME, JSON.stringify(satrain));
  dt.setData("text/html", serializeFragment(slice.content));
  dt.setData("text/plain", sliceText(slice));
}

/** Delete the cut selection as one `cut` transaction. */
export function deleteCut(view: EditorView): void {
  const tr = view.state.tr.deleteSelection();
  joinAt(tr, tr.mapping.map(view.state.selection.from)); // two halves of a list it stood between
  view.dispatch(tr.scrollIntoView().setMeta("uiEvent", "cut"));
}
