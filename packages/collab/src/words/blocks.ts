import * as Y from "yjs";

/** Letters written in a row are one item: each has a clock of its own, counted from the first. */
export type Which = (client: number, clock: number) => boolean;

/** What the page knows of an element by its name. (A mention has an id too, that of a person: it is no block.) */
export interface Kinds {
  /** Does it stand in a line, between the letters? */
  readonly isInline: (name: string) => boolean;
  /** Is it something by itself, without a word in it (a picture, a rule)? */
  readonly isWhole: (name: string) => boolean;
  /** May the letters in such a line have this format? (Code has none.) */
  readonly allows: (name: string, format: string) => boolean;
  /** May such a thing stand in such a line? */
  readonly holds: (line: string, thing: string) => boolean;
  /** What a thing says in letters, for a line that cannot hold it. */
  readonly wordsOf: (thing: Y.XmlElement) => string;
}

export const typeOf = (item: Y.Item): unknown =>
  item.content instanceof Y.ContentType ? item.content.type : null;

/** Parts of a table and columns have no id of their own. They go by the first block inside, whatever kind of cell. */
const NAMELESS: Readonly<Record<string, string>> = {
  tableRow: "row:",
  tableCell: "cell:",
  tableHeader: "cell:",
  column: "column:",
};

/** A toggle has one title and one place for what is in it. They go by the toggle. */
const PARTS: Readonly<Record<string, string>> = {
  toggleSummary: "title:",
  toggleContent: "inside:",
};
const isPart = (element: Y.XmlElement): boolean => PARTS[element.nodeName] !== undefined;

/** The id of a block, also of one that is deleted (`getAttribute` hides it then), or what a part of one goes by. */
export function idOf(element: Y.XmlElement): string | null {
  const id: unknown = element._map.get("id")?.content.getContent().at(-1);
  if (typeof id === "string") return id;
  const part = PARTS[element.nodeName];
  if (part) {
    const whole = element._item?.parent;
    const of = whole instanceof Y.XmlElement ? idOf(whole) : null;
    return of === null ? null : part + of;
  }
  const kind = NAMELESS[element.nodeName];
  if (!kind) return null;
  const inside = firstBlock(element);
  return inside === null ? null : kind + inside;
}

function firstBlock(element: Y.XmlElement): string | null {
  const gone = element._item?.deleted === true;
  for (const item of childrenOf(element)) {
    const child = typeOf(item);
    if (!(child instanceof Y.XmlElement) || (item.deleted && !gone)) continue;
    const id: unknown = child._map.get("id")?.content.getContent().at(-1);
    return typeof id === "string" ? id : firstBlock(child);
  }
  return null;
}

const firstElement = (element: Y.XmlElement, kinds?: Kinds): Y.XmlElement | null => {
  const gone = element._item?.deleted === true;
  for (const item of childrenOf(element)) {
    const child = typeOf(item);
    if (child instanceof Y.XmlElement && (gone || !item.deleted))
      return kinds?.isInline(child.nodeName) ? null : child;
  }
  return null;
};

/** What a line goes by: its id, or for the title of a toggle, which has none, the one of the block it begins. */
export function nameOf(line: Y.XmlElement): string | null {
  for (let at = line; ; ) {
    const id = isPart(at) ? null : idOf(at);
    if (id !== null) return id;
    const parent = at._item?.parent;
    if (!(parent instanceof Y.XmlElement) || firstElement(parent) !== at) return null;
    at = parent;
  }
}

/** The line that a block with this name begins with: a paragraph is itself, a toggle has its title. */
export function lineIn(element: Y.XmlElement, kinds: Kinds): Y.XmlElement {
  const first = holdsText(element) ? null : firstElement(element, kinds);
  return first ? lineIn(first, kinds) : element;
}

export function isIn(fragment: Y.XmlFragment, item: Y.Item | null): boolean {
  for (let at = item; at; ) {
    const { parent } = at;
    if (parent === fragment) return true;
    at = parent instanceof Y.AbstractType ? parent._item : null;
  }
  return false;
}

export const childrenOf = (type: { readonly _start: Y.Item | null }): Y.Item[] => {
  const out: Y.Item[] = [];
  for (let at = type._start; at; at = at.right) out.push(at);
  return out;
};

/** The lines this change deleted (what has text or a thing like a mention directly in it), and the pictures. */
export function deletedLines(
  tr: Y.Transaction,
  fragment: Y.XmlFragment,
  kinds: Kinds,
): readonly Y.XmlElement[] {
  const out = new Set<Y.XmlElement>();
  Y.iterateDeletedStructs(tr, tr.deleteSet, (struct) => {
    if (!(struct instanceof Y.Item)) return;
    const type = typeOf(struct);
    if (type instanceof Y.XmlElement) {
      if (kinds.isWhole(type.nodeName) && isIn(fragment, struct)) out.add(type);
      if (!kinds.isInline(type.nodeName)) return;
    } else if (!(type instanceof Y.XmlText)) return;
    const { parent } = struct;
    if (
      parent instanceof Y.XmlElement &&
      parent._item?.deleted &&
      Y.isDeleted(tr.deleteSet, parent._item.id) &&
      isIn(fragment, parent._item)
    )
      out.add(parent);
  });
  return [...out];
}

/** The texts this change deleted in lines that are still there: when a line has several, writing it may leave one. */
export function deletedTexts(tr: Y.Transaction, fragment: Y.XmlFragment): readonly Y.XmlText[] {
  const out = new Set<Y.XmlText>();
  Y.iterateDeletedStructs(tr, tr.deleteSet, (struct) => {
    const text = struct instanceof Y.Item ? typeOf(struct) : null;
    if (!(text instanceof Y.XmlText) || !(text.parent instanceof Y.XmlElement)) return;
    const line = text.parent._item;
    if (line && !line.deleted && isIn(fragment, line)) out.add(text);
  });
  return [...out];
}

/** Add the ids of all blocks this change deleted (to be called before the library forgets what was in them). */
export function noteGone(tr: Y.Transaction, into: Set<string>, kinds: Kinds): void {
  Y.iterateDeletedStructs(tr, tr.deleteSet, (struct) => {
    const element = struct instanceof Y.Item ? typeOf(struct) : null;
    const isBlock = element instanceof Y.XmlElement && !kinds.isInline(element.nodeName);
    const id = isBlock ? idOf(element) : null;
    if (id !== null) into.add(id);
  });
}

/** Elements this change wrote, by id. */
export function addedElements(
  tr: Y.Transaction,
  fragment: Y.XmlFragment,
  kinds: Kinds,
): ReadonlyMap<string, Y.XmlElement> {
  const out = new Map<string, Y.XmlElement>();
  for (const [client, clock] of tr.afterState) {
    const before = tr.beforeState.get(client) ?? 0;
    if (clock === before) continue;
    const structs = tr.doc.store.clients.get(client) ?? [];
    for (let i = Y.findIndexSS(structs, before); i < structs.length; i++) {
      const item = structs[i];
      if (!(item instanceof Y.Item) || item.deleted) continue;
      const element = typeOf(item);
      if (!(element instanceof Y.XmlElement) || !isIn(fragment, item)) continue;
      if (kinds.isInline(element.nodeName)) continue;
      const id = idOf(element);
      if (id !== null) out.set(id, element);
    }
  }
  return out;
}

/** Every block, and the parts of one (rows, titles). */
export function* elementsOf(fragment: Y.XmlFragment, kinds: Kinds): Generator<Y.XmlElement> {
  for (const element of fragment.createTreeWalker((x) => x instanceof Y.XmlElement))
    if (element instanceof Y.XmlElement && !kinds.isInline(element.nodeName)) yield element;
}

export function elementWith(
  fragment: Y.XmlFragment,
  id: string | null,
  kinds: Kinds,
): Y.XmlElement | undefined {
  if (id === null) return undefined;
  for (const element of elementsOf(fragment, kinds)) if (idOf(element) === id) return element;
  return undefined;
}

/** Is there a letter in it, or a picture, a mention or another thing somebody put there? */
export function hasContent(element: Y.XmlElement, kinds: Kinds): boolean {
  if (kinds.isInline(element.nodeName) || kinds.isWhole(element.nodeName)) return true;
  return element
    .toArray()
    .some((child) =>
      child instanceof Y.XmlElement
        ? hasContent(child, kinds)
        : child instanceof Y.XmlText && child.length > 0,
    );
}

export const holdsText = (element: Y.XmlElement): boolean =>
  element.toArray().some((child) => child instanceof Y.XmlText);
/** Is it a line that has something in it: text, or a thing like a mention? */
export const isLine = (element: Y.XmlElement, { isInline }: Kinds): boolean =>
  element
    .toArray()
    .some((child) =>
      child instanceof Y.XmlElement ? isInline(child.nodeName) : child instanceof Y.XmlText,
    );
