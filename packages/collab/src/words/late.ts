/**
 * What arrives in a block after I removed it. Whoever writes in a block looks after their own words, but the writer may
 * have closed the page before my move or conversion reached them. Then the one who removed the block carries them over.
 * For that the words have to be there still: a document forgets what is deleted unless it is told not to.
 */
import * as Y from "yjs";
import type { Id, Say } from "./again.ts";
import {
  childrenOf,
  elementsOf,
  elementWith,
  idOf,
  type Kinds,
  lineIn,
  nameOf,
  typeOf,
  type Which,
} from "./blocks.ts";
import { bringBack, cellBack, followLetters, homeOf, moveIn, WORTH_KEEPING } from "./homes.ts";
import { holds, lettersEver, lettersOf, putBack } from "./letters.ts";

/** An element, or a letter, by its number. */
const key = (client: number, clock: number): string => `${client}:${clock}`;

/** Is this item, or anything around it, one of these? */
function isUnder(item: Y.Item, these: (id: string) => boolean): boolean {
  for (let at: Y.Item | null = item; at; ) {
    if (these(key(at.id.client, at.id.clock))) return true;
    at = at.parent instanceof Y.AbstractType ? at.parent._item : null;
  }
  return false;
}

/** Keep what is inside these elements when they are deleted. Returns how to stop. */
function keeps(doc: Y.Doc, these: (id: string) => boolean): () => void {
  const { gcFilter } = doc;
  const filter = (item: Y.Item): boolean => gcFilter(item) && !isUnder(item, these);
  doc.gcFilter = filter;
  return () => {
    if (doc.gcFilter === filter) doc.gcFilter = gcFilter;
  };
}

/**
 * The same for a server, which cannot know who will carry the words over: what is in any block that went stays as long
 * as the room is open, or the words that arrive after it would be lost on the way.
 */
export function keepsBlocks(doc: Y.Doc): void {
  const { gcFilter } = doc;
  doc.gcFilter = (item) => {
    if (!gcFilter(item)) return false;
    for (let at: Y.Item | null = item; at; ) {
      if (at.deleted && typeOf(at) instanceof Y.XmlElement) return false;
      at = at.parent instanceof Y.AbstractType ? at.parent._item : null;
    }
    return true;
  };
}

/** What of a deleted block can still be read. */
const isKept = (item: Y.Item): boolean => !(item.content instanceof Y.ContentDeleted);

/** The letters and things in a line that went, each by its number. None when it is no line. */
function idsIn(line: Y.XmlElement, { isInline }: Kinds): ReadonlySet<string> {
  const out = new Set<string>();
  const add = ({ id, length }: Y.Item): void => {
    for (let i = 0; i < length; i++) out.add(key(id.client, id.clock + i));
  };
  for (const child of childrenOf(line)) {
    const type = typeOf(child);
    if (type instanceof Y.XmlText) for (const item of childrenOf(type)) add(item);
    else if (type instanceof Y.XmlElement && isInline(type.nodeName)) add(child);
  }
  return out;
}

/** The letters in a block, whatever they are in there. */
export function* lettersIn(block: Y.XmlElement, kinds: Kinds): Generator<Id> {
  const open = [block];
  for (let at = open.pop(); at; at = open.pop())
    for (const child of childrenOf(at)) {
      const type = typeOf(child);
      if (type instanceof Y.XmlElement && !kinds.isInline(type.nodeName)) open.push(type);
      if (!(type instanceof Y.XmlText)) continue;
      for (const { id, content, length } of childrenOf(type))
        if (content instanceof Y.ContentString)
          for (let i = 0; i < length; i++) yield { client: id.client, clock: id.clock + i };
    }
}

/** What has this number, also when it is deleted; `null` when the document has forgotten it. */
export function itemAt(doc: Y.Doc, { client, clock }: Id): Y.Item | null {
  if (Y.getState(doc.store, client) <= clock) return null;
  const item = Y.getItem(doc.store, Y.createID(client, clock));
  return item instanceof Y.Item ? item : null;
}

/** What one change brought into blocks that I had removed before it. */
interface Late {
  /** Letters and things, by the line they are in. */
  readonly lines: ReadonlyMap<Y.XmlElement, Set<string>>;
  /** Whole blocks: a new item in a list that had gone, a new line in a cell. */
  readonly blocks: readonly Y.XmlElement[];
}

function lateIn(tr: Y.Transaction, removed: (id: string) => boolean, kinds: Kinds): Late {
  const lines = new Map<Y.XmlElement, Set<string>>();
  const blocks: Y.XmlElement[] = [];
  const isNew = ({ id }: Y.Item): boolean => id.clock >= (tr.beforeState.get(id.client) ?? 0);
  /** An element that went before this change, because of me. */
  const isMineGone = (element: unknown): element is Y.XmlElement =>
    element instanceof Y.XmlElement &&
    element._item !== null &&
    element._item.deleted &&
    !isNew(element._item) &&
    isUnder(element._item, removed);
  const add = (line: Y.XmlElement, item: Y.Item): void => {
    const all = lines.get(line) ?? new Set<string>();
    lines.set(line, all);
    for (let i = 0; i < item.length; i++) all.add(key(item.id.client, item.id.clock + i));
  };
  for (const [client, clock] of tr.afterState) {
    const before = tr.beforeState.get(client) ?? 0;
    if (clock === before) continue;
    const structs = tr.doc.store.clients.get(client) ?? [];
    for (let i = Y.findIndexSS(structs, before); i < structs.length; i++) {
      const item = structs[i];
      if (!(item instanceof Y.Item) || !item.deleted || !isKept(item)) continue;
      const { parent } = item;
      const type = typeOf(item);
      if (item.content instanceof Y.ContentString) {
        const line = parent instanceof Y.XmlText ? parent.parent : null;
        if (isMineGone(line)) add(line, item);
      } else if (type instanceof Y.XmlElement && isMineGone(parent)) {
        if (kinds.isInline(type.nodeName)) add(parent, item);
        else blocks.push(type);
      }
    }
  }
  return { lines, blocks };
}

/** What the late words need to know of the page and its people. */
interface LateOptions {
  readonly isMine: (client: number) => boolean;
  readonly firstOf: (id: Id) => Id;
  readonly whereNow: (id: Id) => Id | null;
  readonly copiesOf: (id: Id) => readonly Id[];
  readonly say: Say;
  readonly kinds: Kinds;
  readonly here: () => ReadonlySet<number>;
}

/**
 * Words that came too late, from one writer each. While that writer is here they wait, because the writer carries them
 * over, and does it better. Of several the next one sees what the one before it did: each looks where its words go when
 * its turn is there.
 */
export function createLate(
  doc: Y.Doc,
  fragment: Y.XmlFragment,
  { isMine, firstOf, whereNow, copiesOf, say, kinds, here }: LateOptions,
): {
  /** I took these elements away, two numbers each. */
  removed(elements: readonly number[]): void;
  /** Look what of this change came too late. */
  arrive(tr: Y.Transaction): void;
  /** What to do for those whose turn it is. */
  work(tr: Y.Transaction): readonly (() => void)[];
  waits(): boolean;
  destroy(): void;
} {
  const mine = new Set<string>();
  const isRemoved = (id: string): boolean => mine.has(id);
  const stopKeeping = keeps(doc, isRemoved);
  let late: { readonly client: number; readonly carry: (tr: Y.Transaction) => void }[] = [];

  /** It can be read still, and was not written again somewhere else. */
  const was = (item: Y.Item): boolean => isKept(item) && whereNow(item.id) === null;
  /** `all`: every letter that came too late into this line, `ids` those of one writer. */
  const carryLetters = (
    tr: Y.Transaction,
    line: Y.XmlElement,
    ids: ReadonlySet<string>,
    all: ReadonlySet<string>,
  ): void => {
    const which: Which = (client, clock) =>
      ids.has(key(client, clock)) && whereNow({ client, clock }) === null;
    const letters = lettersOf(tr, line, which, isKept);
    const count = letters.keep.filter(Boolean).length;
    if (count === 0) return;
    const copy = elementWith(fragment, nameOf(line), kinds);
    if (copy) {
      putBack(lineIn(copy, kinds), letters, true, say, kinds);
      return;
    }
    const ever = lettersEver(tr, line, which, whereNow, isKept);
    const joined = followLetters(doc, ever, whereNow, say, kinds);
    if (joined) joined();
    // Nobody moved it: it was deleted for good, and then a word or two go with it. From an empty line nothing was taken,
    // and what was only brought here from a place where I did not delete it is not mine to take.
    else if (
      count >= WORTH_KEEPING ||
      !holds(letters, (...id) => !all.has(key(...id))) ||
      letters.ids.some((id, i) => letters.keep[i] && copiesOf(id).length > 1 && !wasMine(id, line))
    )
      bringBack(tr, fragment, line, kinds, say, was);
  };
  /** Were all its words in something else that I deleted as well? The writer only moved them: they stay deleted. */
  const wasDeleted = (block: Y.XmlElement): boolean => {
    const ids = [...lettersIn(block, kinds)];
    return ids.length > 0 && ids.every((id) => wasMine(id, block));
  };
  /** Was I the one who deleted this letter where it was last, before the writer put it into this block? */
  const wasMine = (id: Id, { _item: own }: Y.XmlElement): boolean => {
    const isHere = (one: string): boolean =>
      own !== null && one === key(own.id.client, own.id.clock);
    const last = copiesOf(id)
      .flatMap((copy) => itemAt(doc, copy) ?? [])
      .findLast((item) => !isUnder(item, isHere));
    return last !== undefined && isUnder(last, isRemoved);
  };
  const carryBlock = (tr: Y.Transaction, block: Y.XmlElement): void => {
    if (wasDeleted(block)) return;
    const cells = new Map<Y.XmlElement, Y.XmlElement>();
    const pages = new Map<string, Y.XmlElement>();
    for (const element of elementsOf(fragment, kinds)) {
      const name = idOf(element);
      if (name !== null) pages.set(name, element);
    }
    const carry = (one: Y.XmlElement): void => {
      const inside = childrenOf(one).filter(isKept).map(typeOf);
      const blocks = inside.filter(
        (type): type is Y.XmlElement =>
          type instanceof Y.XmlElement && !kinds.isInline(type.nodeName),
      );
      if (pages.has(idOf(one) ?? "")) {
        // I have this block as well. Its writer may have joined another line with it meanwhile.
        const all = idsIn(one, kinds);
        if (all.size > 0) carryLetters(tr, one, all, all);
        blocks.forEach(carry);
        return;
      }
      const home = homeOf(one, pages);
      const cell = home?.child === one ? null : cellBack(tr, one, cells, say, isKept);
      if (cell) cell();
      // (Something around it that I deleted does not come back with it.)
      else if (home && home.child !== one && isOld(home.child))
        bringBack(tr, fragment, one, kinds, say, isKept);
      else if (home) moveIn(tr, home, new Set(), say, isKept);
      // Nothing that was around it is there any more (a list that I made lines of): its lines stand by themselves. From
      // the last one: each goes to the same place, before the one that came before it.
      else if (blocks.length > 0) blocks.reverse().forEach(carry);
      else if (kinds.isWhole(one.nodeName) || lettersOf(tr, one, () => true, was).text !== "")
        bringBack(tr, fragment, one, kinds, say, was);
    };
    carry(block);
  };
  const isOld = ({ _item }: Y.XmlElement): boolean =>
    _item !== null && isRemoved(key(_item.id.client, _item.id.clock));
  /** The letters by who wrote them first. */
  const byWriter = (ids: ReadonlySet<string>): ReadonlyMap<number, ReadonlySet<string>> => {
    const out = new Map<number, Set<string>>();
    for (const id of ids) {
      const [client = 0, clock = 0] = id.split(":").map(Number);
      const writer = firstOf({ client, clock }).client;
      const own = out.get(writer) ?? new Set<string>();
      out.set(writer, own.add(id));
    }
    return out;
  };

  return {
    removed(elements) {
      for (let i = 0; i + 1 < elements.length; i += 2)
        mine.add(key(elements[i] ?? 0, elements[i + 1] ?? 0));
    },
    arrive(tr) {
      const { lines, blocks } = lateIn(tr, isRemoved, kinds);
      for (const [line, all] of lines)
        for (const [client, ids] of byWriter(all))
          late.push({ client, carry: (next) => carryLetters(next, line, ids, all) });
      for (const block of blocks)
        if (block._item)
          late.push({ client: block._item.id.client, carry: (next) => carryBlock(next, block) });
    },
    work(tr) {
      if (late.length === 0) return [];
      const people = here();
      const isDue = ({ client }: (typeof late)[number]): boolean =>
        isMine(client) || !people.has(client);
      const due = late.filter(isDue);
      late = late.filter((one) => !isDue(one));
      return due.map(
        ({ carry }) =>
          () =>
            carry(tr),
      );
    },
    waits: () => late.length > 0,
    destroy: stopKeeping,
  };
}
