import { hashJSON } from "@satrain/core";
import * as Y from "yjs";
import type { Again, Say } from "./again.ts";
import {
  elementsOf,
  hasContent,
  holdsText,
  idOf,
  isLine,
  type Kinds,
  lineIn,
  typeOf,
} from "./blocks.ts";
import { homeOf, moveIn } from "./homes.ts";
import { type Letters, lettersOf, missing, plain, plainLine, putBack } from "./letters.ts";

/** Origin of what is put back: a change of this editor, and no step of its undo. */
export const KEEPING = "satrain:keeping";

/** What `twice` has and its other copy in `kept` has not goes there, then `twice` goes. */
function join(
  tr: Y.Transaction,
  twice: readonly Y.XmlElement[],
  kept: ReadonlyMap<string, Y.XmlElement>,
  letters: (element: Y.XmlElement) => Letters,
  kinds: Kinds,
  say: Say,
): void {
  const housed = new Set<Y.XmlElement>();
  for (const element of twice) {
    const copy = kept.get(idOf(element) ?? "");
    if (isLine(element, kinds)) {
      if (copy) putBack(lineIn(copy, kinds), letters(element), false, say, kinds);
      continue;
    }
    for (const child of element.toArray()) {
      if (!(child instanceof Y.XmlElement) || kept.has(idOf(child) ?? "")) continue;
      const home = hasContent(child, kinds) ? homeOf(child, kept) : null;
      if (home) moveIn(tr, home, housed, say);
    }
  }
  for (const { _item } of twice) if (_item && !_item.deleted) _item.delete(tr);
}

/**
 * Two people moved one block at the same moment: each wrote it at another place, and it was there twice. A copy made
 * on purpose has ids of its own, so an id that was deleted (`gone`) and is there twice is one block. Two programs may
 * also give one id to blocks of their own: those both stay, and one gets another id. Who came later and did not see the
 * move goes by the words. `deleting` is told what goes. Gives back the author it wrote as, `null` when nothing was there
 * twice: nobody else looks after those words, should their line go before the others hear of this.
 */
export function joinCopies(
  doc: Y.Doc,
  fragment: Y.XmlFragment,
  gone: ReadonlySet<string>,
  deleting: (elements: readonly Y.XmlElement[]) => void,
  kinds: Kinds,
  say: Say,
): number | null {
  const byId = new Map<string, Y.XmlElement[]>();
  for (const element of elementsOf(fragment, kinds)) {
    const id = idOf(element);
    if (id !== null) byId.set(id, [...(byId.get(id) ?? []), element]);
  }
  const kept = new Map<string, Y.XmlElement>();
  const twice = new Set<Y.XmlElement>();
  const goes = (element: Y.XmlElement): boolean => {
    for (let at: unknown = element; at instanceof Y.XmlElement; at = at.parent)
      if (twice.has(at)) return true;
    return false;
  };
  for (const [id, all] of byId) {
    if (all.length < 2) continue;
    // The same one on every screen, should two editors do this at once. (Of a line and the toggle that was made of it,
    // the toggle: its title is the line.)
    all.sort(
      (a, b) =>
        Number(holdsText(a)) - Number(holdsText(b)) ||
        order(a) - order(b) ||
        clockOf(a) - clockOf(b),
    );
    const stays = all.find((element) => !goes(element));
    if (!stays) continue;
    kept.set(id, stays);
    for (const element of all)
      if (element !== stays && (goes(element) || gone.has(id) || alike(element, stays)))
        twice.add(element);
  }
  if (twice.size === 0) return null;
  const leaving = [...twice];
  const first = (): void => deleting(leaving);
  let again: Again[] = [];
  const last = (): void => say(again);
  return sameForAll(doc, first, last, (at, tr) => {
    again = [];
    const here = new Map([...kept].map(([id, element]) => [id, at(element)]));
    const letters = (element: Y.XmlElement): Letters => {
      const all = lettersOf(tr, element, () => false);
      const stays = here.get(idOf(element) ?? "");
      return { ...all, keep: missing(all.text, stays ? plainLine(lineIn(stays, kinds)) : "") };
    };
    join(tr, leaving.map(at), here, letters, kinds, (some) => void again.push(...some));
  });
}

/**
 * Two people may do this at the same moment, before they hear of each other. Both then write one and the same change,
 * letter for letter, and Yjs takes it once: it is tried out on a copy of the document first, and the author's number
 * comes from what was written there. `first` and `last` are each editor's own part of it.
 */
function sameForAll(
  doc: Y.Doc,
  first: () => void,
  last: () => void,
  work: (at: (element: Y.XmlElement) => Y.XmlElement, tr: Y.Transaction) => void,
): number {
  const trial = new Y.Doc();
  Y.applyUpdate(trial, Y.encodeStateAsUpdate(doc));
  trial.clientID = 0;
  const before = Y.encodeStateVector(trial);
  trial.transact((tr) => work((element) => twinOf(trial, element), tr));
  const author = Number.parseInt(hashJSON([...Y.encodeStateAsUpdate(trial, before)]).slice(-6), 36);
  trial.destroy();
  doc.transact((tr) => {
    tr.meta.set("addToHistory", false);
    first();
    const own = doc.clientID;
    // An author who has written here already did something else.
    if (Y.getState(doc.store, author) === 0) doc.clientID = author;
    try {
      work((element) => element, tr);
    } finally {
      doc.clientID = own;
    }
    last();
  }, KEEPING);
  return author;
}

/** The same element in a copy of the document. */
function twinOf(copy: Y.Doc, element: Y.XmlElement): Y.XmlElement {
  const item = element._item && Y.getItem(copy.store, element._item.id);
  const twin = item instanceof Y.Item ? typeOf(item) : null;
  if (!(twin instanceof Y.XmlElement)) throw new Error("The copy lacks an element.");
  return twin;
}
const order = (element: Y.XmlElement): number => element._item?.id.client ?? 0;
const clockOf = (element: Y.XmlElement): number => element._item?.id.clock ?? 0;

const textOf = (element: Y.XmlElement): string =>
  element
    .toArray()
    .flatMap((child) => (child instanceof Y.XmlText ? [plain(child)] : []))
    .join("");

/** Fewer letters than this in common say nothing about two lines on their own. */
const TELLING = 12;

/** Are these two copies of one thing, and not two things that were given the same id? */
function alike(a: Y.XmlElement, b: Y.XmlElement, telling = TELLING): boolean {
  if (holdsText(a) || holdsText(b)) {
    const [short = "", long = ""] = [textOf(a), textOf(b)].sort((x, y) => x.length - y.length);
    const both = missing(short, long).filter((gone) => !gone).length;
    return both >= telling && both >= short.length * 0.7;
  }
  // What is in them has the same ids too: then a few letters are enough.
  const inside = new Map(blocksIn(b).map((child) => [idOf(child), child]));
  return blocksIn(a).some((child) => {
    const other = inside.get(idOf(child));
    if (!other || idOf(child) === null) return false;
    return (child.length === 0 && other.length === 0) || alike(child, other, 1);
  });
}

const blocksIn = (element: Y.XmlElement): Y.XmlElement[] =>
  element.toArray().flatMap((child) => (child instanceof Y.XmlElement ? [child] : []));
