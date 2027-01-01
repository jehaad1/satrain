import * as Y from "yjs";
import { type Id, type Say, writeAgain } from "./again.ts";
import { idOf, type Kinds, nameOf, typeOf, type Which } from "./blocks.ts";
import { copyOf } from "./copy-of.ts";
import { isInside, type Letters, lettersOf, plainLine, startOf, writeIn } from "./letters.ts";
import { letterAt } from "./notes.ts";

/** A block that somebody deleted comes back when at least this many letters were written in it unseen. */
export const WORTH_KEEPING = 12;

export interface Home {
  /** What was written new in the block that moved. */
  readonly child: Y.XmlElement;
  readonly into: Y.XmlElement;
  /** Ids of what stood before it, nearest first. */
  readonly after: readonly string[];
}

/** A new item in a list that somebody moved: the list at its new place is where it belongs. */
export function homeOf(line: Y.XmlElement, copies: ReadonlyMap<string, Y.XmlElement>): Home | null {
  let child = line;
  for (;;) {
    const parent = child._item?.parent;
    if (!(parent instanceof Y.XmlElement)) return null;
    const into = copies.get(idOf(parent) ?? "");
    if (into) {
      const after: string[] = [];
      for (let at = child._item?.left ?? null; at; at = at.left) {
        const before = typeOf(at);
        const id = before instanceof Y.XmlElement ? idOf(before) : null;
        if (id !== null) after.push(id);
      }
      return { child, into, after };
    }
    child = parent;
  }
}

/**
 * A cell that somebody deleted with words in it that they had not seen, while its row is still there: those words get a
 * cell of their own in that place. `null` when the line is in no such cell. `cells`: the new ones of this change, by the
 * old ones.
 */
export function cellBack(
  tr: Y.Transaction,
  line: Y.XmlElement,
  cells: Map<Y.XmlElement, Y.XmlElement>,
  say: Say,
  was?: (item: Y.Item) => boolean,
): (() => void) | null {
  let cell: unknown = line.parent;
  while (cell instanceof Y.XmlElement && !/^table(Cell|Header)$/.test(cell.nodeName))
    cell = cell.parent;
  if (!(cell instanceof Y.XmlElement)) return null;
  const old = cell;
  const row = old.parent;
  if (!old._item?.deleted || !(row instanceof Y.XmlElement) || row._item?.deleted !== false)
    return null;
  return () => {
    const letters: Id[] = [];
    const copy = copyOf(tr, line, letters, line.nodeName, was);
    writeAgain(tr.doc, letters, say, () => {
      const there = cells.get(old);
      if (there) {
        there.insert(there.length, [copy]);
        return;
      }
      let before = old._item?.left ?? null;
      while (before?.deleted) before = before.left;
      const made = new Y.XmlElement(old.nodeName);
      made.insert(0, [copy]);
      row.insert(before ? row.toArray().findIndex((x) => x._item === before) + 1 : 0, [made]);
      cells.set(old, made);
    });
  };
}

export function moveIn(
  tr: Y.Transaction,
  { child, into, after }: Home,
  housed: Set<Y.XmlElement>,
  say: Say,
  was?: (item: Y.Item) => boolean,
): void {
  if (housed.has(child)) return;
  housed.add(child);
  const ids = into.toArray().map((x) => (x instanceof Y.XmlElement ? idOf(x) : null));
  const near = after.find((id) => ids.includes(id));
  const letters: Id[] = [];
  const copy = copyOf(tr, child, letters, child.nodeName, was);
  writeAgain(tr.doc, letters, say, () =>
    into.insert(near === undefined ? 0 : ids.indexOf(near) + 1, [copy]),
  );
}

/**
 * Somebody joined this line with another one while I wrote in it: what was in it is in that one now. My letters go
 * beside the ones they were written beside, and `null` when none of those is there.
 */
export const followLine = (
  tr: Y.Transaction,
  line: Y.XmlElement,
  which: Which,
  whereNow: (id: Id) => Id | null,
  say: Say,
  kinds: Kinds,
): (() => void) | null => followLetters(tr.doc, lettersOf(tr, line, which), whereNow, say, kinds);

/** The same for the letters of a line that went before now. */
export function followLetters(
  doc: Y.Doc,
  letters: Letters,
  whereNow: (id: Id) => Id | null,
  say: Say,
  kinds: Kinds,
): (() => void) | null {
  const { text, keep, ids, things } = letters;
  const now = (i: number): Id | null => {
    const id = keep[i] || things?.has(i) ? undefined : ids[i];
    return id ? whereNow(id) : null;
  };
  const behind: (() => void)[] = [];
  const before: (() => void)[] = [];
  for (let from = 0, to = 0; from < text.length; from = to + 1) {
    to = from;
    while (to < text.length && keep[to]) to++;
    if (to === from) continue;
    let left: Id | null = null;
    for (let i = from - 1; i >= 0 && !left; i--) left = now(i);
    let right: Id | null = null;
    for (let i = to; i < text.length && !left && !right; i++) right = now(i);
    const near = left ?? right;
    if (!near) return null;
    const end = to;
    const work = (): void => {
      const item = letterAt(doc, near);
      const into = item?.parent;
      const line = into instanceof Y.XmlText ? into.parent : null;
      if (!item || !(into instanceof Y.XmlText) || !(line instanceof Y.XmlElement)) return;
      let at = startOf(line, into) + near.clock - item.id.clock + (left ? 1 : 0);
      for (let one = item.left; one; one = one.left)
        if (!one.deleted && one.countable) at += one.length;
      if (isInside(plainLine(line), at)) at++;
      writeIn(line, at, letters, from, end, say, kinds);
    };
    // (Two behind one letter: the last one first, so that they stand in order.)
    if (left) behind.unshift(work);
    else before.push(work);
  }
  if (behind.length + before.length === 0) return null;
  return () => {
    for (const work of [...behind, ...before]) work();
  };
}

/** A line nobody else has any more returns to where it was, on the first level of the page. */
export function bringBack(
  tr: Y.Transaction,
  fragment: Y.XmlFragment,
  line: Y.XmlElement,
  { isWhole }: Kinds,
  say: Say,
  was?: (item: Y.Item) => boolean,
): void {
  let top = line._item;
  while (top && top.parent !== fragment)
    top = top.parent instanceof Y.AbstractType ? top.parent._item : null;
  let before = top?.left ?? null;
  while (before?.deleted) before = before.left;
  const index = before ? fragment.toArray().findIndex((x) => x._item === before) + 1 : 0;
  // What is right in a cell or a list may not be on the page itself.
  const stays = line.parent === fragment || isWhole(line.nodeName);
  const kind = stays ? line.nodeName : "paragraph";
  const letters: Id[] = [];
  const back = copyOf(tr, line, letters, kind, was);
  const name = nameOf(line);
  if (name !== null) back.setAttribute("id", name);
  writeAgain(tr.doc, letters, say, () => fragment.insert(index, [back]));
}
