import { isRemote } from "../internal/transactions.ts";
import {
  type EditorState,
  type EditorView,
  type NodeType,
  Plugin,
  PluginKey,
  type ProseNode,
  type ResolvedPos,
  TextSelection,
  type Transaction,
} from "../kernel/index.ts";
import { findSpot, goAlong, type Spot, spotAt, staysBeside } from "./go-along.ts";
import { addedRanges, idOf } from "./ranges.ts";
import { letterIdsOf } from "./undo-letters.ts";

/** Somebody else took away the block a person was writing in. */
interface Lost {
  /** Where it was. */
  readonly at: number;
  /** The caret the engine put somewhere near. While it stays there, the person has not chosen another place. */
  readonly caret: number;
  /** The line and the place in it: both may come back. */
  readonly spot: Spot;
  /** An item of a list is followed by an item. */
  readonly item: NodeType | null;
  readonly since: number;
}

const key = new PluginKey<Lost | null>("satrainOwnLine");

/** So long a held Backspace is still meant for the words that are gone, ms. */
const STILL_ERASING_MS = 1500;

/**
 * Somebody deletes the block another person is writing in, or makes a table or a picture of it. The caret has to go
 * somewhere, and that is a line of somebody else: the next words would be glued to it. So the place is remembered, and
 * the next thing the person writes begins a line of its own there. Nothing is added for a person who writes no more.
 */
export function ownLine(now: () => number = Date.now): Plugin {
  return new Plugin<Lost | null>({
    key,
    state: {
      init: () => null,
      apply(tr, lost, before, after) {
        if (isRemote(tr)) return tr.docChanged ? afterOthers(tr, lost, before, after, now) : lost;
        if (!lost || (!tr.docChanged && !tr.selectionSet)) return lost;
        // A repair or a new id is not a choice of the person.
        const moved = tr.mapping.map(lost.caret, -1);
        if (tr.getMeta("addToHistory") !== false || after.selection.head !== moved) return null;
        return { ...lost, at: tr.mapping.map(lost.at, -1), caret: moved };
      },
    },
    appendTransaction(trs, _before, state) {
      // An undo brought the words back: so is the caret.
      const lost = key.getState(state);
      if (!lost || !trs.some(isRemote)) return null;
      const added = trs.length === 1 && trs[0] ? addedRanges(trs[0].mapping) : [];
      const ids = letterIdsOf(state);
      const at = ids && findSpot(ids, lost.spot, state.doc, added, true);
      return at === null ? null : state.tr.setSelection(TextSelection.create(state.doc, at));
    },
    props: {
      handleDOMEvents: {
        keydown(view, event) {
          const lost = key.getState(view.state);
          if (!lost || /^(Shift|Alt|AltGraph|Control|Meta|CapsLock)$/.test(event.key)) return false;
          // The space behind the last word of the line that is gone: no line begins with it.
          if (event.key === " " && !event.metaKey && !event.ctrlKey && !event.altKey) {
            event.preventDefault();
            return true;
          }
          const erases = event.key === "Backspace" || event.key === "Delete";
          if (erases && (event.repeat || now() - lost.since < STILL_ERASING_MS)) {
            event.preventDefault();
            return true;
          }
          const writes = /^(Enter|Dead|.)$/u.test(event.key) || event.keyCode === 229;
          const chord = event.metaKey || (event.ctrlKey && !event.getModifierState("AltGraph"));
          if (writes && !chord) {
            begin(view, lost);
            // The new line is the one that was asked for.
            if (event.key !== "Enter") return false;
            event.preventDefault();
            return true;
          }
          return release(view);
        },
        // Without a key: dictation, an emoji panel, a suggestion over the keyboard.
        beforeinput(view, event) {
          if (!key.getState(view.state) || !event.inputType.startsWith("insert")) return false;
          if (event.data !== " ") return write(view);
          event.preventDefault();
          return true;
        },
        compositionstart: write,
        paste: write,
        pointerdown: release,
      },
    },
  });
}

function write(view: EditorView): boolean {
  const lost = key.getState(view.state);
  if (lost) begin(view, lost);
  return false;
}

/** The person chose this place, even if the caret is there already. */
function release(view: EditorView): boolean {
  if (key.getState(view.state))
    view.dispatch(view.state.tr.setSelection(view.state.selection).setMeta("addToHistory", true));
  return false;
}

function begin(view: EditorView, lost: Lost): void {
  const { state } = view;
  if (!view.editable) return;
  const place = roomFor(state, lost);
  if (!place) return;
  const { pos, node } = place;
  const tr = state.tr.insert(pos, node);
  view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))).scrollIntoView());
}

/** The nearest place at or behind the lost block that takes an empty line. */
function roomFor(state: EditorState, lost: Lost): { pos: number; node: ProseNode } | null {
  let $at = state.doc.resolve(Math.min(lost.at, state.doc.content.size));
  if ($at.parent.isTextblock) $at = state.doc.resolve($at.after());
  for (; ; $at = state.doc.resolve($at.after())) {
    const { parent } = $at;
    const index = $at.index();
    const line = lineIn($at);
    for (const type of [line, lost.item]) {
      const node = type && parent.canReplaceWith(index, index, type) ? type.createAndFill() : null;
      if (node) return { pos: $at.pos, node };
    }
    if ($at.depth === 0) return null;
  }
}

/** The plain line of this parent. */
function lineIn($at: ResolvedPos): NodeType | null {
  const { defaultType } = $at.parent.contentMatchAt($at.index());
  return defaultType?.isTextblock ? defaultType : null;
}

function afterOthers(
  tr: Transaction,
  lost: Lost | null,
  before: EditorState,
  after: EditorState,
  now: () => number,
): Lost | null {
  const caret = after.selection.head;
  if (lost) return { ...lost, at: tr.mapping.map(lost.at, 1), caret };
  const { selection } = before;
  if (!(selection instanceof TextSelection) || isBlank(before.doc)) return null;
  const { $head } = selection;
  if (!$head.parent.isTextblock) return null;
  // The innermost block that is still there; what it held around the caret is not.
  let depth = $head.depth;
  while (depth > 0 && !lives($head, depth, tr)) depth--;
  if (depth === $head.depth) return null;
  const ids = letterIdsOf(before);
  const spot = ids && spotAt(ids, before.doc, $head.pos);
  // The words are still there, perhaps at another place or joined to a line, and the caret is with them.
  if (!spot || staysBeside(spot, tr.mapping, $head.pos)) return null;
  if (goAlong(ids, before.doc, after.doc, tr.mapping, $head.pos) !== null) return null;
  const gone = $head.node(depth + 1);
  return {
    at: tr.mapping.map($head.after(depth + 1), 1),
    caret,
    spot,
    item: isItem(gone) ? gone.type : null,
    since: now(),
  };
}

/** Text of the page. The caption of a picture is text as well, but nobody goes on writing there. */
const isLine = (node: ProseNode): boolean => node.isTextblock && node.type.spec.isolating !== true;

/** Is this block around the caret still a block of its kind? It may have moved, or have another name. */
function lives($head: ResolvedPos, depth: number, tr: Transaction): boolean {
  const node = $head.node(depth);
  const id = idOf(node);
  const { pos, deletedAfter } = tr.mapping.mapResult($head.before(depth), -1);
  const there = tr.doc.nodeAt(pos);
  const kept = id && (!there || idOf(there) !== id) ? find(tr.doc, id)?.node : there;
  if (!kept || kept.isTextblock !== node.isTextblock || isLine(kept) !== isLine(node)) return false;
  return id !== null || !deletedAfter || kept.content.eq(node.content);
}

/** One empty line: what an editor shows until the page of the others is there. Nobody wrote in it. */
export const isBlank = (doc: ProseNode): boolean =>
  doc.childCount === 1 && doc.child(0).isTextblock && doc.child(0).content.size === 0;

/** An item of a list; the row of a table is none. */
const isItem = (node: ProseNode): boolean => /Item$/.test(node.type.name);

function find(doc: ProseNode, id: string): { pos: number; node: ProseNode } | null {
  let hit: { pos: number; node: ProseNode } | null = null;
  doc.descendants((node, pos) => {
    if (idOf(node) === id) hit = { pos, node };
    return hit === null && !node.isTextblock;
  });
  return hit;
}
