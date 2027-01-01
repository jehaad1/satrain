import { CLOSE_AFTER_META } from "../events/types.ts";
import { setToggleOpen } from "../features/toggle/state.ts";
import {
  BlockRangeSelection,
  closeHistory,
  type EditorState,
  Fragment,
  type NodeType,
  type ProseNode,
  Selection,
  type Transaction,
} from "../kernel/index.ts";
import { ITEM_OF, isLine, isList, joinAt, leaveItem, openList } from "./join.ts";
import type { BlockSpan } from "./land.ts";

/** What blocks can be turned into. */
export interface TurnTarget {
  /** `paragraph`, `heading`, `codeBlock`, a kind of list, `toggle`, `blockquote` or `callout`. */
  readonly type: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
}

/** A block taken apart: the line that carries its words, and what stands under it. */
interface Parts {
  readonly line: ProseNode | null;
  readonly rest: readonly ProseNode[];
}

const isItem = (node: ProseNode): boolean => /^(list|task)Item$/.test(node.type.name);
// module-state-ok: immutable
const FRAMES = new Set(["blockquote", "callout"]);
const isFrame = (node: ProseNode): boolean => FRAMES.has(node.type.name);
const childrenOf = (node: ProseNode | null | undefined): readonly ProseNode[] => [
  ...(node?.children ?? []),
];

/** The attributes the new type knows too: id, colors, direction, indent belong to the block, not to its kind. */
const kept = (node: ProseNode, type: NodeType): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(node.attrs).filter(([key]) => type.spec.attrs && key in type.spec.attrs),
  );

function partsOf(node: ProseNode): Parts {
  if (isLine(node)) return { line: node, rest: [] };
  const [first, ...rest] = childrenOf(node);
  if (node.type.name === "toggle") {
    return { line: first ?? null, rest: rest[0] ? linesOf(rest[0]) : [] };
  }
  if ((isItem(node) || isFrame(node)) && first && isLine(first)) return { line: first, rest };
  return { line: null, rest: isFrame(node) ? childrenOf(node) : [node] };
}

/** The words of a line for a block of `type`: code has plain text only, and its line breaks are characters. */
function wordsFor(line: ProseNode, type: NodeType): Fragment {
  const { schema } = type;
  if (type.spec.code) {
    if (line.type.spec.code) return line.content;
    const text = line.textBetween(0, line.content.size, "\n", (leaf) => {
      const own = leaf.type.spec["satrainText"];
      return leaf.type.name === "hardBreak" ? "\n" : typeof own === "function" ? own(leaf) : "";
    });
    return text ? Fragment.from(schema.text(text)) : Fragment.empty;
  }
  if (!line.type.spec.code) return line.content;
  const br = schema.nodes["hardBreak"];
  const lines = line.textContent.split("\n");
  if (!br) return Fragment.from(schema.text(lines.join(" ") || " "));
  return Fragment.from(
    lines.flatMap((text, i) => [...(i ? [br.create()] : []), ...(text ? [schema.text(text)] : [])]),
  );
}

/** A line as a block of `type`, with what `from` (its item, its toggle) had of its own. */
const lineAs = (
  type: NodeType,
  line: ProseNode | null,
  from: ProseNode,
  attrs?: TurnTarget["attrs"],
): ProseNode =>
  type.create({ ...kept(from, type), ...attrs }, line ? wordsFor(line, type) : undefined);

/** Every block as one line of `type`; what stood under a line stands below it. Lines of code become one block. */
function asLines(nodes: readonly ProseNode[], type: NodeType, target: TurnTarget): ProseNode[] {
  const out: ProseNode[] = [];
  const add = (node: ProseNode): void => {
    const last = out.at(-1);
    if (type.spec.code && node.type === type && last?.type === type) {
      const text = type.schema.text("\n");
      out[out.length - 1] = last.copy(
        last.content.append(Fragment.from(text)).append(node.content),
      );
    } else out.push(node);
  };
  /** An item among other blocks: its line, and every line under it. */
  const each = (node: ProseNode): void => {
    const holds: boolean = isList(node) || isItem(node);
    if (holds) node.children.forEach(each);
    else add(isLine(node) ? lineAs(type, node, node, target.attrs) : node);
  };
  for (const node of nodes) {
    if (nodes.length > 1 && isList(node)) {
      each(node);
      continue;
    }
    const { line, rest } = partsOf(node);
    // Text in a quote or a callout is text already: only the frame goes. Every line of it is a line of code.
    if (isFrame(node) && (type.name === "paragraph" || type.spec.code))
      for (const child of node.children)
        add(type.spec.code && isLine(child) ? lineAs(type, child, child) : child);
    else {
      if (line) add(lineAs(type, line, isFrame(node) ? line : node, target.attrs));
      for (const child of rest) add(child);
    }
  }
  return out;
}

/** Every block as an item; the lines of a quote or a callout each, and the items of a list in it. */
function asItems(nodes: readonly ProseNode[], list: NodeType): ProseNode[] | null {
  const kind = list.schema.nodes[ITEM_OF[list.name] ?? ""];
  const paragraph = list.schema.nodes["paragraph"];
  if (!kind || !paragraph) return null;
  const items: ProseNode[] = [];
  const item = (node: ProseNode, line: ProseNode, rest: readonly ProseNode[]): ProseNode => {
    const attrs = kept(node, kind);
    // The block is the item now: its id and colors are not said twice.
    const own = node === line ? Object.fromEntries(Object.keys(attrs).map((k) => [k, null])) : {};
    return kind.create(attrs, [lineAs(paragraph, line, line, own), ...rest]);
  };
  const add = (node: ProseNode): boolean => {
    if (isFrame(node) || isList(node)) return node.children.every(add);
    const { line, rest } = partsOf(node);
    const last = items.at(-1);
    if (line) items.push(item(node, line, rest));
    // A picture or a table has no line of its own: it goes under the item above it.
    else if (last) items[items.length - 1] = last.copy(last.content.addToEnd(node));
    else return false;
    return true;
  };
  return nodes.every(add) ? items : null;
}

/** A toggle: the line is its title, what stood under it is in it. */
function asToggle(node: ProseNode, type: NodeType): ProseNode | null {
  const { nodes } = type.schema;
  const { toggleSummary: summary, toggleContent: body, paragraph } = nodes;
  if (!summary || !body || !paragraph) return null;
  if (node.type === type) return node;
  const { line, rest } = partsOf(node);
  if (!line) return null;
  const inside = rest.length > 0 ? rest : [paragraph.create()];
  return type.create(kept(node, type), [
    summary.create(null, wordsFor(line, summary)),
    body.create(null, inside),
  ]);
}

/** Every block as a toggle, the items of a list too. A picture or a table has no line of its own: it goes in the one above. */
function asToggles(nodes: readonly ProseNode[], type: NodeType): ProseNode[] | null {
  const toggles: ProseNode[] = [];
  for (const node of nodes.flatMap((n) => (nodes.length > 1 && isList(n) ? n.children : [n]))) {
    const toggle = asToggle(node, type);
    const last = toggles.at(-1);
    const body = last?.lastChild;
    if (toggle) toggles.push(toggle);
    else if (last?.firstChild && body?.canReplaceWith(body.childCount, body.childCount, node.type))
      toggles[toggles.length - 1] = last.copy(
        Fragment.from([last.firstChild, body.copy(Fragment.from([...linesOf(body), node]))]),
      );
    else return null;
  }
  return toggles;
}

/** What a toggle holds, without the empty line that only holds its place. */
const linesOf = (body: ProseNode): readonly ProseNode[] =>
  body.childCount === 1 && body.firstChild?.isTextblock && body.firstChild.content.size === 0
    ? []
    : body.children;

/** One quote or callout around all of it. A single line is said in its words: a heading in a quote is its text. */
function framed(nodes: readonly ProseNode[], type: NodeType): ProseNode | null {
  const paragraph = type.schema.nodes["paragraph"];
  const [only] = nodes;
  if (!only || !paragraph) return null;
  if (nodes.length > 1)
    return type.create(
      null,
      nodes.flatMap((n) => (isFrame(n) ? n.children : [n])),
    );
  if (isFrame(only)) return type.create(kept(only, type), only.content);
  const { line, rest } = partsOf(only);
  if (!line) return type.create(null, only);
  const own = kept(only, type);
  // The color and indent are the frame's now; the line keeps the rest.
  return type.create(own, [paragraph.create(null, wordsFor(line, paragraph)), ...rest]);
}

/** What stands in place of `nodes`. `null`: they cannot become this. */
function made(nodes: readonly ProseNode[], type: NodeType, target: TurnTarget): ProseNode[] | null {
  if (type.isTextblock)
    return nodes.some((n) => partsOf(n).line || isFrame(n)) ? asLines(nodes, type, target) : null;
  if (type.name in ITEM_OF) {
    const items = asItems(nodes, type);
    return items && [type.create(null, items)];
  }
  if (type.name === "toggle") return asToggles(nodes, type);
  const frame = FRAMES.has(type.name) ? framed(nodes, type) : null;
  return frame && [frame];
}

/** The items of `span` leave their list, last one first: as plain lines, or as items of the list `into`. */
function takeOut(
  tr: Transaction,
  span: BlockSpan,
  nodes: readonly ProseNode[],
  into?: NodeType,
): BlockSpan | null {
  let { from, to } = span;
  let pos = span.to;
  for (const node of [...nodes].reverse()) {
    pos -= node.nodeSize;
    const before = tr.steps.length;
    const at = leaveItem(tr, pos, into);
    if (at === null) return null;
    from = at - (into ? 1 : 0);
    to =
      node === nodes.at(-1)
        ? from + (tr.doc.nodeAt(from)?.nodeSize ?? 0)
        : tr.mapping.slice(before).map(to, -1);
  }
  return { from, to };
}

const nodesIn = (doc: ProseNode, span: BlockSpan): ProseNode[] => {
  const $from = doc.resolve(span.from);
  return $from.parent.children.slice($from.index(), doc.resolve(span.to).index());
};

/** Whether every one of the blocks is this already. */
const isAll = (nodes: readonly ProseNode[], type: NodeType, target: TurnTarget): boolean =>
  nodes.every(
    (n) =>
      n.type === type && Object.entries(target.attrs ?? {}).every(([key, v]) => n.attrs[key] === v),
  );

/** Put the caret at the end of the first line of one block; several stay selected. */
function selectTurned(tr: Transaction, from: number, to: number, several: boolean): void {
  if (several) {
    tr.setSelection(new BlockRangeSelection(tr.doc.resolve(from), tr.doc.resolve(to)));
    return;
  }
  const first = Selection.findFrom(tr.doc.resolve(from), 1, true);
  if (first && first.from < to)
    tr.setSelection(Selection.near(tr.doc.resolve(first.$from.end()), -1));
}

/**
 * The transaction that turns the blocks of `span` into another kind: text, a heading, code, items of a list, toggles, or
 * one quote or callout around them. No words are lost: what stood under a line stays under it, or below it where the new
 * kind holds one line. One undo step. `null` when nothing would change or they cannot become that.
 *
 * @example
 * const tr = turnBlocks(state, { from, to }, { type: "callout" });
 * if (tr) editor.tiptap.view.dispatch(tr);
 * @since 0.1.0
 */
export function turnBlocks(
  state: EditorState,
  span: BlockSpan,
  target: TurnTarget,
): Transaction | null {
  const type = state.schema.nodes[target.type];
  let nodes = nodesIn(state.doc, span);
  const list = state.doc.resolve(span.from).parent;
  if (!type || nodes.length === 0 || list.type === type || isAll(nodes, type, target)) return null;
  const several = nodes.length > 1;
  const tr = closeHistory(state.tr).setMeta(CLOSE_AFTER_META, true);
  let { from, to } = span;
  if (isList(list) && type.name in ITEM_OF) {
    const out = takeOut(tr, span, nodes, type);
    if (!out) return null;
    ({ from, to } = out);
    selectTurned(tr, from, to, several);
    return tr.scrollIntoView();
  }
  if (isList(list) && type.isTextblock) {
    const out = takeOut(tr, span, nodes);
    if (!out) return null;
    ({ from, to } = out);
    nodes = nodesIn(tr.doc, { from, to });
  } else if (isList(list)) {
    openList(tr, to);
    from = openList(tr, from);
    const own = tr.doc.nodeAt(from);
    if (!own) return null;
    to = from + own.nodeSize;
    // Several items in a quote or a callout are a list in it.
    if (several && FRAMES.has(type.name)) nodes = [own];
    else {
      // They are not counted anymore: the list below goes on with their number.
      const below = tr.doc.nodeAt(to);
      const { start } = own.attrs;
      if (typeof start === "number" && below?.type === own.type)
        tr.setNodeAttribute(to, "start", start);
    }
  }
  const turned = made(nodes, type, target);
  const $from = tr.doc.resolve(from);
  const [index, end] = [$from.index(), tr.doc.resolve(to).index()];
  if (!turned || !$from.parent.canReplace(index, end, Fragment.from(turned))) return null;
  tr.replaceWith(from, to, turned);
  to = from + turned.reduce((sum, n) => sum + n.nodeSize, 0);
  let at = from;
  for (const node of turned) {
    setToggleOpen(state, tr, at, true);
    at += node.nodeSize;
  }
  if (type.name in ITEM_OF) {
    const before = tr.steps.length;
    joinAt(tr, to);
    joinAt(tr, from);
    const joined = tr.mapping.slice(before);
    from = joined.map(from + 1);
    to = joined.map(to - 1);
  }
  selectTurned(tr, from, to, several);
  // A heading is taller than the line it was: it stays in sight.
  return tr.scrollIntoView();
}
