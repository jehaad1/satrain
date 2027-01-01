import { closeHistory } from "./pm.ts";
import type { TiptapEditor } from "./tiptap.ts";

type Transaction = TiptapEditor["state"]["tr"];

type AnyCommand = (...args: readonly unknown[]) => boolean;
type Table = Readonly<Record<string, AnyCommand | undefined>>;

// Commands that change content or formatting start a new undo group (EC-UND-01); typing, undo/redo and selection don't.
// One policy for the `commands.*` API and for keyboard shortcuts, so a quick Tab, Shift-Tab, Tab is three undo steps.
const BREAKS_GROUP =
  /^(toggle|unset|wrap|lift|sink|indent|outdent|move|duplicate|insertBlock|insertToggle|insertLink|insertNoteLink|insertDue|updateDue|insertTable|insertColumns|equalize|removeLayout|update(?:Image|Video|Audio|File)|add(?:Row|Column|Layout)|delete(?:Row|Column|Table)|merge|split|sortTable|distribute|clear|trim|set(?!TextSelection|NodeSelection|CellSelection|Content))/;

/** Start a new undo group before the command `name` if it is one that changes content or formatting. */
export function closeGroupFor(editor: TiptapEditor, name: string): void {
  const breaks = BREAKS_GROUP.test(name);
  if ((!breaks && !/^(undo|redo)$/.test(name)) || !editor.view) return;
  // What a merge left broken is repaired first: a command must not count the cells of a half-merged table, and an undo
  // must not take the copy of a block that has the newer words.
  for (const part of Object.values(editor.storage) as { settle?: () => void }[]) part?.settle?.(); // as-ok: by name
  if (breaks) editor.view.dispatch(closeHistory(editor.state.tr));
}

/** Does this transaction start a new undo group? For a sync adapter that owns undo: the history library is not there. */
export function startsGroup(tr: Transaction): boolean {
  // The library does not say which key it writes: ask it with a stand-in.
  const key = closeHistory({ setMeta: (asked: unknown) => asked } as never) as unknown; // as-ok: only `setMeta` is called
  return tr.getMeta(key as string) === true; // as-ok: a plugin key
}

/** Commands that make another kind of block of a line. */
const REMAKES = /^((set|toggle)(Heading|Paragraph|CodeBlock|Blockquote|Callout)|insertToggle)$/;

/** Whether the command would act on a list item by taking it out of its list first. */
export const canLeaveItem = (editor: TiptapEditor, name: string): boolean =>
  REMAKES.test(name) && ((editor.can() as unknown as Table)["leaveItem"]?.(name) ?? false); // as-ok: dynamic table

/** Whether every selected line is plain text (in its item, its quote) already. */
function isText(editor: TiptapEditor): boolean {
  const { doc, selection } = editor.state;
  let text = true;
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.isTextblock && node.type.name !== "paragraph") text = false;
    return text;
  });
  return text;
}

/**
 * Call a command from the live table. A list item that becomes a heading, a quote, … leaves its list first, in the same
 * transaction (EC-LST-15, EC-LST-16): the engine's own way out of a list breaks up every list around it.
 */
export function callCommand(
  editor: TiptapEditor,
  name: string,
  args: readonly unknown[],
): boolean | undefined {
  const table = editor.commands as unknown as Table; // as-ok: dynamic command table
  if (!canLeaveItem(editor, name)) return table[name]?.(...args);
  const chain = editor.chain() as unknown as Record<
    string,
    (...args: readonly unknown[]) => unknown
  >; // as-ok: the same names
  chain["leaveItem"]?.(name);
  // Out of its list an item is text; set once more, it would leave the quote around the list as well.
  if (name !== "setParagraph" || !isText(editor)) chain[name]?.(...args);
  return Boolean(chain["run"]?.());
}

/** Run a registered command by name (typed facades live in the editor module). */
export function runCommand(
  editor: TiptapEditor,
  name: string,
  ...args: readonly unknown[]
): boolean {
  closeGroupFor(editor, name); // before the table is read: a command belongs to the state it was read from
  return callCommand(editor, name, args) ?? false;
}
