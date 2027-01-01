import {
  applyShared,
  keepSelection,
  type LetterIds,
  letterIdsOf,
  type Repairs,
  sharedMark,
  sharedNode,
} from "@satrain/core/engine";
import {
  getRelativeSelection,
  type ProsemirrorBinding,
  ySyncPlugin,
  ySyncPluginKey,
} from "y-prosemirror";
import * as Y from "yjs";
import { type Say, writeAgain } from "./words/again.ts";
import { takeApart } from "./words/deep.ts";
import { type createNumbers, lettersIn } from "./words/numbers.ts";
import { type Child, writePage } from "./write-page.ts";

type EngineTransaction = Parameters<typeof applyShared>[0];
type EngineNode = Parameters<typeof applyShared>[1][number];
type Schema = Parameters<typeof sharedNode>[0];
interface PageChange {
  readonly docChanged: boolean;
  getMeta(key: string): unknown;
}
type ChildElement = ReturnType<Y.XmlFragment["toArray"]>[number];

/** Blocks inside each other, more than any page has. */
const DEEPEST = 100;

/** Marks that may overlap themselves carry a hash behind their name in the shared document. */
export const HASHED_MARK: RegExp = /^(.*)--[a-zA-Z0-9+/=]{8}$/;

/**
 * The Yjs binding with five things done its own way:
 * - A block is one element for as long as it lives, wherever it moves among the others (`write-page.ts`).
 * - A change from outside touches only what changed. The library replaces the whole page for every letter somebody
 *   types, which closed menus, dropped selections of blocks and cells, and cost more the longer the page was.
 * - An element the schema does not allow is repaired. The library deletes it for everybody, with all that is in it.
 * - A block or a mark this editor does not know (a newer version wrote it) stays as it is: from then on nothing is
 *   written here, and `onForeign` is called once. The library deletes it for everybody.
 * - The caret stays with the letter before it when somebody else types at the same place.
 */
export function documentPlugin(
  fragment: Y.XmlFragment,
  repairs: Repairs,
  onDelete: (elements: readonly Child[], isUndo?: boolean) => void = () => undefined,
  numbers: ReturnType<typeof createNumbers> | null = null,
  onForeign: () => void = () => undefined,
): ReturnType<typeof ySyncPlugin> {
  const plugin = ySyncPlugin(fragment);
  // The one binding of the plugin: it is made before the first state.
  const { binding } = plugin.spec.state.init() as { binding: ProsemirrorBinding }; // as-ok: the library's state shape
  const { mapping } = binding;
  // An undo or a redo changed the page, and it is not written yet.
  let isUndo = false;
  const { apply } = plugin.spec.state;
  plugin.spec.state.apply = function (this: unknown, tr: PageChange, ...rest: unknown[]) {
    // (The key of the library's history: `undoOf` in core.)
    if (tr.docChanged && tr.getMeta("history$") !== undefined) isUndo = true;
    return apply.call(this, tr, ...rest);
  };

  /** The numbers of the letters on the page. */
  const letters = (): LetterIds | null => {
    const view = binding.prosemirrorView as { state: Parameters<typeof letterIdsOf>[0] } | null; // as-ok: the engine's view
    return view && letterIdsOf(view.state);
  };

  /** Is there anything this editor cannot read? What it shows is then not what is written. */
  let isForeign = false;

  const render = (): readonly EngineNode[] => {
    const { state } = binding.prosemirrorView as { state: { schema: Schema } }; // as-ok: the engine's view
    const ids = letters();
    let broken = false;
    const nodesOf = (element: ChildElement, deep = 0): readonly EngineNode[] => {
      if (element instanceof Y.XmlText) {
        joinTexts(element, numbers?.say, onDelete);
        const texts = textNodes(element, state.schema, () => {
          isForeign = true;
        });
        mapping.set(element, [...texts]);
        return texts;
      }
      if (!(element instanceof Y.XmlElement)) return [];
      const known = mapping.get(element);
      if (known && !Array.isArray(known) && !parts.has(known)) return [known as EngineNode]; // as-ok: one node per element
      isForeign ||= !state.schema.nodes[element.nodeName];
      const tooDeep = deep === DEEPEST;
      isDeep ||= tooDeep;
      const inside = tooDeep ? linesInside(element) : element.toArray();
      const children = inside.flatMap((child) => nodesOf(child, deep + 1));
      const { client, clock } = element._item?.id ?? { client: 0, clock: 0 };
      const made = sharedNode(
        state.schema,
        // (Not a block of the page any more: what is in it stands in its place.)
        tooDeep && inside.length > 0 && !(inside[0] instanceof Y.XmlText) ? "" : element.nodeName,
        element.getAttributes(),
        children,
        `${client}-${clock}`,
      );
      const [only] = made.nodes;
      if (ids && only?.isTextblock && made.nodes.length === 1) numbers?.read(ids, element, only);
      // Also one around it: the next write looks into a block only when it is not the one on the page.
      const isBroken = made.repaired || inside.some((child) => parts.has(mapping.get(child) ?? {}));
      if (!isBroken && only)
        mapping.set(element, only as never); // as-ok: the library's own node type
      else {
        broken = true;
        // Positions are counted with this; it is no node of the page, so the next write corrects the element.
        const stand = { nodeSize: made.nodes.reduce((sum, n) => sum + n.nodeSize, 0) };
        parts.add(stand);
        mapping.set(element, stand as never); // as-ok: only its size is read
      }
      return made.nodes;
    };
    const nodes = fragment.toArray().flatMap((child) => nodesOf(child));
    if (broken) repairs.owe(writeRepair);
    return nodes;
  };
  /** Stand-ins in `mapping` for elements that are not on the page as they are written. */
  const parts = new WeakSet<object>();

  /** Is there a tree deeper than any page? Before the page is written over it, it is taken apart. */
  let isDeep = false;
  const apart = (): void => {
    if (!isDeep || isForeign) return;
    isDeep = false;
    takeApart(fragment, (work) =>
      binding.doc.transact((tr) => {
        tr.meta.set("addToHistory", false);
        work();
      }, ySyncPluginKey),
    );
  };

  // (Not in `_prosemirrorChanged`: the library makes one change of all that happens there.)
  const { view: makeView } = plugin.spec;
  plugin.spec.view = function (this: unknown, view: unknown) {
    const made = makeView?.call(this as never, view as never) ?? {}; // as-ok: the library's own plugin
    return {
      ...made,
      update: (...now: Parameters<NonNullable<typeof made.update>>) => {
        if (isDeep && (view as { editable: boolean }).editable) binding.mux(apart);
        made.update?.(...now);
      },
    };
  };

  /** The page as people see it becomes what is written. */
  const writeRepair = (): void => {
    const doc = fragment.doc;
    const view = binding.prosemirrorView;
    if (!doc || !view || isForeign) return;
    binding.mux(() => {
      apart();
      doc.transact((tr) => {
        tr.meta.set("addToHistory", false);
        writePage(doc, fragment, view.state.doc as unknown as EngineNode, binding, onDelete); // as-ok: the engine's node
      }, ySyncPluginKey);
    });
  };

  /** The page as it came from the shared document, until somebody changes it here. */
  let shown: unknown = null;
  const show = (): void => {
    const view = binding.prosemirrorView;
    if (!view) return;
    const before = view.state;
    const tr: EngineTransaction = before.tr.setMeta("addToHistory", false);
    const nodes = render();
    applyShared(tr, nodes);
    const ids = letters();
    if (ids) sameNumbers(ids, tr.doc.children, nodes);
    keepSelection(tr, before);
    view.dispatch(tr.setMeta(ySyncPluginKey, { isChangeOrigin: true }));
    shown = view.state.doc;
    if (isForeign && !toldForeign) {
      toldForeign = true;
      onForeign();
    }
  };
  let toldForeign = false;

  binding._prosemirrorChanged = (page: unknown): void => {
    const view = binding.prosemirrorView;
    if (!view || isForeign) return;
    // Whoever may only read puts nothing right for the others: the server would refuse it, and end their line.
    if (!(view as unknown as { editable: boolean }).editable && page === shown) return; // as-ok: the engine's view
    binding.doc.transact((tr) => {
      const ids = letters();
      const align = (line: Y.XmlElement, node: EngineNode): void => {
        if (ids) numbers?.align(ids, line, node);
      };
      const deleting = (gone: readonly Child[]): void => onDelete(gone, isUndo);
      writePage(binding.doc, fragment, page as EngineNode, binding, deleting, align); // as-ok: the engine's node
      isUndo = false;
      if (ids) numbers?.wrote(ids, linesIn(tr, mapping), newIn(tr));
      binding.beforeTransactionSelection = getRelativeSelection(binding, view.state);
    }, ySyncPluginKey);
  };
  binding._observeFunction = (_events: unknown, transaction: Y.Transaction): void => {
    if (!binding.prosemirrorView) return;
    binding.mux(() => {
      const forget = (type: unknown): void => void mapping.delete(type as Y.AbstractType<unknown>); // as-ok: a key
      Y.iterateDeletedStructs(transaction, transaction.deleteSet, (struct) => {
        if (struct instanceof Y.Item && struct.content instanceof Y.ContentType)
          forget(struct.content.type);
      });
      for (const type of transaction.changed.keys()) forget(type);
      for (const type of transaction.changedParentTypes.keys()) forget(type);
      show();
    });
  };
  binding._forceRerender = (): void => {
    mapping.clear();
    binding.mux(() => show());
  };
  return plugin;
}

/** The lines in an element, without the blocks around them. No calls inside calls, however deep it is. */
function linesInside(element: Y.XmlElement): readonly ChildElement[] {
  const out: ChildElement[] = [];
  const open: ChildElement[] = element.toArray().reverse();
  for (let at = open.pop(); at; at = open.pop()) {
    const children = at instanceof Y.XmlElement ? at.toArray() : [];
    if (children.some((child) => child instanceof Y.XmlElement)) open.push(...children.reverse());
    else out.push(at);
  }
  return out;
}

/** A line may be made of the parts of two: it has the numbers of the one it was made to be. */
function sameNumbers(
  ids: LetterIds,
  page: readonly EngineNode[],
  nodes: readonly EngineNode[],
): void {
  const same = (node: EngineNode, other: EngineNode): void => {
    if (ids.has(other) && node.content.size === other.content.size) ids.name(node, ids.of(other));
  };
  if (page.length === nodes.length) {
    page.forEach((node, i) => {
      const other = nodes[i];
      if (!other || node === other || node.type !== other.type) return;
      if (node.isTextblock) same(node, other);
      else sameNumbers(ids, node.children, other.children);
    });
    return;
  }
  // What a merge broke is not repaired yet: a block may have lost the one around it. The lines go by their ids then, or
  // a letter that comes in anywhere on the page would be nobody's, and each editor would write it again with the next key.
  const others = linesById(nodes);
  for (const [id, all] of linesById(page)) {
    const there = others.get(id);
    if (there?.length !== all.length) continue;
    all.forEach((node, i) => {
      const other = there[i];
      if (other && node !== other && node.type === other.type) same(node, other);
    });
  }
}

/** Every line by its id, or by the one of the block it is the title of. */
function linesById(
  nodes: readonly EngineNode[],
  around = "",
  out = new Map<string, EngineNode[]>(),
): ReadonlyMap<string, readonly EngineNode[]> {
  for (const node of nodes) {
    const id = typeof node.attrs["id"] === "string" ? node.attrs["id"] : around;
    if (!node.isTextblock) linesById(node.children, id, out);
    else if (id) out.set(id, [...(out.get(id) ?? []), node]);
  }
  return out;
}

/** Did this change of mine write it? */
const newIn = (tr: Y.Transaction): ((id: { client: number; clock: number }) => boolean) => {
  const since = tr.beforeState.get(tr.doc.clientID) ?? 0;
  return ({ client, clock }) => client === tr.doc.clientID && clock >= since;
};

/** The lines this change wrote in, with what they are on the page. */
function linesIn(
  tr: Y.Transaction,
  mapping: ProsemirrorBinding["mapping"],
): ReadonlyMap<Y.XmlElement, EngineNode> {
  const out = new Map<Y.XmlElement, EngineNode>();
  const isNew = newIn(tr);
  const add = (element: unknown): void => {
    if (!(element instanceof Y.XmlElement) || element._item?.deleted) return;
    const node = mapping.get(element) as unknown as EngineNode | undefined; // as-ok: one node per element
    if (node && !Array.isArray(node) && node.isTextblock) out.set(element, node);
  };
  const walk = (type: Y.XmlFragment | Y.XmlElement): void => {
    for (const child of type.toArray())
      if (child instanceof Y.XmlElement && child._item && isNew(child._item.id)) {
        add(child);
        walk(child);
      }
  };
  for (const type of tr.changed.keys() as Iterable<unknown>) {
    if (type instanceof Y.XmlText) add(type.parent);
    else if (type instanceof Y.XmlFragment) {
      add(type);
      walk(type);
    }
  }
  return out;
}

/**
 * Two people begin to write in one empty line: each makes a text of their own, side by side. The one whose text comes
 * second moves it into the first; on every other screen the two already read as one. It says which letters these are:
 * somebody else may be writing the line anew at that moment, and then they are there twice.
 */
function joinTexts(
  text: Y.XmlText,
  say: Say = () => undefined,
  onDelete: (elements: readonly Child[]) => void = () => undefined,
): void {
  const next = text._item?.right;
  if (!next || next.deleted || !(next.content instanceof Y.ContentType)) return;
  const other = next.content.type;
  if (!(other instanceof Y.XmlText) || next.id.client !== text.doc?.clientID) return;
  const moved = other.toDelta() as { insert: string }[]; // as-ok: text only
  const { doc } = text;
  doc.transact((tr) => {
    writeAgain(doc, lettersIn(other), say, () =>
      text.applyDelta([{ retain: text.length }, ...moved]),
    );
    onDelete([other]);
    next.delete(tr);
  });
}

function textNodes(text: Y.XmlText, schema: Schema, onForeign: () => void): readonly EngineNode[] {
  const runs = text.toDelta() as readonly {
    insert: unknown;
    attributes?: Record<string, object>;
  }[]; // as-ok: Yjs delta
  const out: EngineNode[] = [];
  for (const { insert, attributes } of runs) {
    if (typeof insert !== "string" || insert === "") continue;
    // A mark this version does not know: its text stays.
    const marks = Object.entries(attributes ?? {}).flatMap(([name, attrs]) => {
      const known = HASHED_MARK.exec(name)?.[1] ?? name;
      if (!schema.marks[known]) onForeign();
      return sharedMark(schema, known, attrs as Record<string, unknown>) ?? []; // as-ok: mark attributes
    });
    out.push(schema.text(insert, marks));
  }
  return out;
}
