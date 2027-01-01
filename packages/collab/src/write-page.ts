import { isBlockId } from "@satrain/core";
import type { applyShared } from "@satrain/core/engine";
import { type ProsemirrorBinding, updateYFragment } from "y-prosemirror";
import * as Y from "yjs";

type EngineNode = Parameters<typeof applyShared>[1][number];
/** What stands in a fragment. */
export type Child = ReturnType<Y.XmlFragment["toArray"]>[number];
type LibraryNode = Parameters<typeof updateYFragment>[2];

/**
 * Write the page into the shared document so that each block stays the element it is. The library goes by position: to
 * move one block it rewrote all those between the two places, each into its neighbor, and what somebody else was
 * writing in one of them landed in another block. Here a block is found by its id; only a block that moved is written
 * again, and lines without ids (rows, cells) keep their element when they are the same as before. `onDelete` is told
 * before an element goes, also when it is written again elsewhere, and of a text in a line when it went.
 */
export function writePage(
  doc: Y.Doc,
  target: Y.XmlFragment | Y.XmlElement,
  node: EngineNode,
  binding: ProsemirrorBinding,
  onDelete: (elements: readonly Child[]) => void = () => undefined,
  /** Tells the letters apart before the library compares them as text. */
  align: (line: Y.XmlElement, node: EngineNode) => void = () => undefined,
): void {
  if (node.isTextblock && target instanceof Y.XmlElement) {
    align(target, node);
    // A letter put in again there has no marks yet. The library passes over a text it remembers with the same nodes, and
    // the letter would stay bold here and plain for everybody else.
    for (const child of target.toArray())
      if (child instanceof Y.XmlText) binding.mapping.delete(child);
  }
  // Text with its marks and the things in it: the library's part.
  if (node.inlineContent || node.childCount === 0 || node.isLeaf) {
    const texts = target.toArray().filter((child) => child instanceof Y.XmlText);
    if (node.inlineContent || target.length > 0 || target instanceof Y.XmlElement)
      updateYFragment(doc, target, node as unknown as LibraryNode, binding); // as-ok: the library types its own copy
    // Of several texts in a line the library may leave one, and somebody may be writing in the others.
    const gone = texts.filter((text) => text._item?.deleted);
    if (gone.length > 0) onDelete(gone);
    return;
  }
  if (target instanceof Y.XmlElement) writeAttributes(target, node.attrs);
  writeChildren(doc, target, node.children, binding, onDelete, align);
  binding.mapping.set(target, node as unknown as LibraryNode); // as-ok: see above
}

/** What a block is, for finding it again: its kind and its id. */
const keyOfNode = (node: EngineNode): string | null => {
  const id: unknown = node.attrs["id"];
  return typeof id === "string" ? `${node.type.name} ${id}` : null;
};
const keyOfElement = (element: Child): string | null => {
  if (!(element instanceof Y.XmlElement)) return null;
  const id: unknown = element.getAttribute("id");
  return typeof id === "string" ? `${element.nodeName} ${id}` : null;
};

/**
 * Rows and cells have no id of their own: they are known by the first one in them. By its place alone a row that moved
 * was written into the row that stood there, and what somebody else did in that one at the same moment came into both.
 */
const insideOfNode = (node: EngineNode): string | null => {
  for (let at: EngineNode | null = node.firstChild; at && !at.isText; at = at.firstChild)
    if (typeof at.attrs["id"] === "string") return `${node.type.name} > ${at.attrs["id"]}`;
  return null;
};
const insideOfElement = (element: Child): string | null => {
  if (!(element instanceof Y.XmlElement)) return null;
  for (let at = element.firstChild; at instanceof Y.XmlElement; at = at.firstChild) {
    const id: unknown = at.getAttribute("id");
    if (typeof id === "string") return `${element.nodeName} > ${id}`;
  }
  return null;
};
const nameOfNode = (node: EngineNode): string | null => keyOfNode(node) ?? insideOfNode(node);
const nameOfElement = (element: Child): string | null =>
  keyOfElement(element) ?? insideOfElement(element);

/** Does the element still hold what the node holds? The blocks in it may have got other ids. */
const sameContent = (there: unknown, node: EngineNode): boolean =>
  typeof there === "object" &&
  there !== null &&
  "content" in there &&
  sameInside(there as EngineNode, node); // as-ok: the engine's own node, typed by the library

function sameInside(a: EngineNode, b: EngineNode): boolean {
  if (a === b) return true;
  if (a.childCount !== b.childCount) return false;
  if (a.inlineContent || b.inlineContent) return a.content.eq(b.content);
  return a.children.every((one, i) => {
    const other = b.child(i);
    return (
      one === other ||
      (one.type === other.type &&
        equal({ ...one.attrs, id: null }, { ...other.attrs, id: null }) &&
        sameInside(one, other))
    );
  });
}

function writeChildren(
  doc: Y.Doc,
  target: Y.XmlFragment | Y.XmlElement,
  nodes: readonly EngineNode[],
  binding: ProsemirrorBinding,
  onDelete: (elements: readonly Child[]) => void,
  align: (line: Y.XmlElement, node: EngineNode) => void,
): void {
  const { mapping } = binding;
  const elements = target.toArray();
  const known = (at: number, node: EngineNode | undefined): boolean => {
    const element = elements[at];
    return element !== undefined && (mapping.get(element) as unknown) === node; // as-ok: compared by identity only
  };
  const same = (at: number, node: EngineNode | undefined): boolean => {
    if (node === undefined) return false;
    if (known(at, node)) return true;
    const element = elements[at];
    const name = nameOfNode(node);
    return name !== null && element !== undefined && nameOfElement(element) === name;
  };
  const keep = (at: number, node: EngineNode): void => {
    const element = elements[at];
    if (element instanceof Y.XmlElement && !known(at, node))
      writePage(doc, element, node, binding, onDelete, align);
  };

  let start = 0;
  let [endE, endN] = [elements.length, nodes.length];
  for (; start < endE && start < endN && same(start, nodes[start]); start++)
    keep(start, nodes[start] as EngineNode); // as-ok: `same` saw it
  while (endE > start && endN > start && same(endE - 1, nodes[endN - 1])) {
    endE--;
    endN--;
    keep(endE, nodes[endN] as EngineNode); // as-ok: `same` saw it
  }
  if (start === endE && start === endN) return;

  const stays = pairs(elements.slice(start, endE), nodes.slice(start, endN), binding);
  // From the end, so that the places before it stay right.
  let [e, n] = [endE - start, endN - start];
  const between = (toE: number, toN: number): void => {
    for (const gone of elements.slice(start + toE, start + e)) mapping.delete(gone);
    if (e > toE) {
      onDelete(elements.slice(start + toE, start + e));
      target.delete(start + toE, e - toE);
    }
    const fresh = nodes.slice(start + toN, start + n);
    if (fresh.length === 0) return;
    const made = fresh.map((node) => new Y.XmlElement(node.type.name));
    target.insert(start + toE, made);
    fresh.forEach((node, i) => {
      const element = made[i];
      if (element) writePage(doc, element, node, binding, onDelete, align);
    });
  };
  for (const [atE, atN] of stays.toReversed()) {
    between(atE + 1, atN + 1);
    keep(start + atE, nodes[start + atN] as EngineNode); // as-ok: a pair is two places that exist
    [e, n] = [atE, atN];
  }
  between(0, 0);
}

/** Is there another block with its id anywhere in the document, of whatever kind? (A toggle has the id of its line.) */
function isTaken(element: Y.XmlElement): boolean {
  const id: unknown = element.getAttribute("id");
  const root = element.doc && rootOf(element);
  if (!root) return false;
  for (const one of root.createTreeWalker((x) => x instanceof Y.XmlElement))
    if (one !== element && one instanceof Y.XmlElement && one.getAttribute("id") === id)
      return true;
  return false;
}

function rootOf(element: Y.XmlElement): Y.XmlFragment | null {
  let at: Y.AbstractType<unknown> | null = element.parent;
  while (at instanceof Y.XmlElement) at = at.parent;
  return at instanceof Y.XmlFragment ? at : null;
}

/** Which elements stay for which nodes, both in order: as many as can stay without being written again. */
function pairs(
  elements: readonly Child[],
  nodes: readonly EngineNode[],
  { mapping }: ProsemirrorBinding,
): readonly (readonly [number, number])[] {
  const byName = new Map<string, number>();
  const byNode = new Map<unknown, number>();
  elements.forEach((element, i) => {
    const name = nameOfElement(element);
    if (name !== null && !byName.has(name)) byName.set(name, i);
    const node = mapping.get(element);
    if (node && !byNode.has(node)) byNode.set(node, i);
  });
  const found: [number, number][] = [];
  /** Of the pairs, the elements and the nodes: one that moved is not the one that stands in its place. */
  const [oldOnes, newOnes] = [new Set<number>(), new Set<number>()];
  nodes.forEach((node, i) => {
    const name = nameOfNode(node);
    const at = (name === null ? undefined : byName.get(name)) ?? byNode.get(node);
    if (at === undefined) return;
    found.push([at, i]);
    oldOnes.add(at);
    newOnes.add(i);
  });
  const fixed = heaviestInOrder(found, elements.length, (at) => nodes[at]?.nodeSize ?? 0);
  // What is left between two that stay, without an id: the changed row is still that row.
  const out: (readonly [number, number])[] = [];
  let [e, n] = [0, 0];
  for (const stop of [...fixed, [elements.length, nodes.length] as const]) {
    for (; e < stop[0] && n < stop[1]; e++, n++) {
      const [element, node] = [elements[e], nodes[n]];
      const alike =
        element instanceof Y.XmlElement &&
        node !== undefined &&
        element.nodeName === node.type.name &&
        !oldOnes.has(e) &&
        !newOnes.has(n) &&
        // It gets an id now, or another one because two blocks have the same or because it was none. Written anew
        // instead, by two people at once, the block would be there twice.
        (keyOfElement(element) === null
          ? keyOfNode(node) === null || sameContent(mapping.get(element), node)
          : sameContent(mapping.get(element), node) &&
            (!isBlockId(element.getAttribute("id")) || isTaken(element)));
      if (!alike) break;
      out.push([e, n]);
    }
    if (stop[0] < elements.length || stop[1] < nodes.length) out.push(stop);
    [e, n] = [stop[0] + 1, stop[1] + 1];
  }
  return out;
}

/**
 * Of the pairs, those whose first numbers grow (the second ones do already), with the most on them: when a line and a
 * long table change places, it is the line that moves. Whoever is in the table then notices nothing.
 */
function heaviestInOrder(
  found: readonly [number, number][],
  places: number,
  weightOf: (node: number) => number,
): readonly [number, number][] {
  const weights: number[] = [];
  const before: number[] = [];
  /** For a range of places: the pair at the end of the heaviest run there (a binary indexed tree). */
  const best = new Int32Array(places + 1).fill(-1);
  const weightAt = (i: number): number => (i < 0 ? 0 : (weights[i] ?? 0));
  let last = -1;
  found.forEach(([at, node], i) => {
    let from = -1;
    for (let p = at; p > 0; p -= p & -p) {
      const other = best[p] ?? -1;
      if (weightAt(other) > weightAt(from)) from = other;
    }
    before[i] = from;
    weights[i] = weightAt(from) + weightOf(node);
    for (let p = at + 1; p <= places; p += p & -p)
      if (weightAt(i) > weightAt(best[p] ?? -1)) best[p] = i;
    if (weightAt(i) > weightAt(last)) last = i;
  });
  const out: [number, number][] = [];
  for (let i = last; i >= 0; i = before[i] ?? -1) {
    const pair = found[i];
    if (pair) out.push(pair);
  }
  return out.reverse();
}

function writeAttributes(element: Y.XmlElement, attrs: Readonly<Record<string, unknown>>): void {
  const there = element.getAttributes() as Record<string, unknown>; // as-ok: values are JSON
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null) {
      if (there[name] !== undefined) element.removeAttribute(name);
    } else if (!equal(there[name], value)) element.setAttribute(name, value as string); // as-ok: any JSON is stored
  }
  for (const name of Object.keys(there))
    if (attrs[name] === undefined) element.removeAttribute(name);
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const [x, y] = [Object.entries(a), Object.entries(b)];
  return x.length === y.length && x.every(([k, v]) => equal(v, (b as Record<string, unknown>)[k])); // as-ok: read by name
}
