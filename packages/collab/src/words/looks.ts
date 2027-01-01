import * as Y from "yjs";
import type { Id } from "./again.ts";
import { childrenOf, type Kinds } from "./blocks.ts";
import { KEEPING } from "./copies.ts";
import type { Formats } from "./letters.ts";
import { type Copy, CUT, letterAt, copiesOf as readNote } from "./notes.ts";
import { LOOK, seenOf, signed } from "./signed.ts";

/** A letter, and the formats it should have where it is now. */
interface Look {
  readonly id: Id;
  readonly formats: Formats;
}

/** A letter whose look a change made another one. */
interface Made extends Look {
  /** What wrote each of these formats, if it was written in this change and not only taken away. */
  readonly by: ReadonlyMap<string, Id>;
}

type Is = (item: Y.Item) => boolean;

/** The letters of this text for which `which` holds, with the formats that differ between `is` and `was`. */
function looksIn(text: Y.XmlText, is: Is, was: Is, which: Is): readonly Made[] {
  const out: Made[] = [];
  const [all, before] = [new Map<string, Y.Item>(), new Map<string, Y.Item>()];
  const valueIn = (formats: ReadonlyMap<string, Y.Item>, key: string): unknown => {
    const content = formats.get(key)?.content;
    return content instanceof Y.ContentFormat ? (content.value ?? null) : null;
  };
  for (const item of childrenOf(text)) {
    const { content, id, length } = item;
    if (content instanceof Y.ContentFormat) {
      if (is(item)) all.set(content.key, item);
      if (was(item)) before.set(content.key, item);
    } else if (item.countable && which(item)) {
      const keys = [...new Set([...all.keys(), ...before.keys()])].filter(
        (key) => !isOne(valueIn(all, key), valueIn(before, key)),
      );
      if (keys.length === 0) continue;
      const formats = Object.fromEntries(keys.map((key) => [key, valueIn(all, key)]));
      const by = new Map(
        keys.flatMap((key) => {
          const from = all.get(key);
          return from && !was(from) ? [[key, from.id] as const] : [];
        }),
      );
      for (let i = 0; i < length; i++)
        out.push({ id: { client: id.client, clock: id.clock + i }, formats, by });
    }
  }
  return out;
}

const isOne = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const nameOf = ({ client, clock }: Id): string => `${client}-${clock}`;
const isNewIn = (tr: Y.Transaction, { client, clock }: Id): boolean =>
  clock >= (tr.beforeState.get(client) ?? 0);
/** Was this on the page before this change? */
const wasIn =
  (tr: Y.Transaction): Is =>
  (item) =>
    !isNewIn(tr, item.id) && (!item.deleted || Y.isDeleted(tr.deleteSet, item.id));
const isThere: Is = ({ deleted }) => !deleted;
const textsIn = (tr: Y.Transaction): readonly Y.XmlText[] =>
  [...tr.changed.keys()].flatMap((type) => (type instanceof Y.XmlText ? [type] : []));

/** The letters that stayed where they are, and what this change made of their look. */
const looksMade = (tr: Y.Transaction): readonly Made[] =>
  textsIn(tr).flatMap((text) =>
    looksIn(text, isThere, wasIn(tr), (item) => !item.deleted && !isNewIn(tr, item.id)),
  );

const isFormat: Is = ({ content }) => content instanceof Y.ContentFormat;

/** The formats this change wrote, by the text they are in, also when that is gone. */
function formatsIn(tr: Y.Transaction): ReadonlyMap<Y.XmlText, readonly Id[]> {
  const out = new Map<Y.XmlText, Id[]>();
  for (const [client, clock] of tr.afterState) {
    const before = tr.beforeState.get(client) ?? 0;
    const structs = clock > before ? (tr.doc.store.clients.get(client) ?? []) : [];
    for (let i = structs.length > 0 ? Y.findIndexSS(structs, before) : 0; i < structs.length; i++) {
      const item = structs[i];
      if (!(item instanceof Y.Item) || !isFormat(item)) continue;
      if (!(item.parent instanceof Y.XmlText) || !isNewIn(tr, item.id)) continue;
      const own = out.get(item.parent) ?? [];
      own.push(item.id);
      out.set(item.parent, own);
    }
  }
  return out;
}

/** Formats that came into a text after letters had gone from it, and what they made of those letters. */
function looksLate(
  tr: Y.Transaction,
): readonly { formats: readonly Id[]; made: readonly Made[] }[] {
  return [...formatsIn(tr)].flatMap(([text, formats]) => {
    const isNew: Is = (item) => isNewIn(tr, item.id);
    const isGone: Is = (item) =>
      item.deleted && item.countable && !isNew(item) && !Y.isDeleted(tr.deleteSet, item.id);
    if (!childrenOf(text).some(isGone)) return [];
    // (With a text that is gone its formats went too, and what comes into it is taken away at once.)
    const isIn: Is = (item) => isThere(item) || text._item?.deleted === true;
    return [{ formats, made: looksIn(text, isIn, (item) => isIn(item) && !isNew(item), isGone) }];
  });
}

/** What is known of the letters and the people. */
export interface Looking {
  readonly meta: Y.Map<unknown>;
  readonly kinds: Kinds;
  readonly isMine: (client: number) => boolean;
  readonly here: () => ReadonlySet<number>;
  readonly firstOf: (id: Id) => Id;
  readonly copiesOf: (id: Id) => readonly Id[];
  /** The copies that the change heard last has told of. */
  readonly heard: () => readonly Copy[];
  /** The first of my changes that the others cannot have seen; `null` when they may have seen them all. */
  readonly unsent: () => number | null;
  readonly now: () => number;
}

/** So many letters whose look somebody changed are remembered. */
const REMEMBERED = 20_000;
/** So long a copy may not know of a format when its writer does not say what they had seen, ms. */
const UNSIGNED_MS = 5000;
/** So long it is remembered which letters were written again, for when somebody leaves, ms; and so many times. */
const [RECENT_MS, RECENT] = [60_000, 1000];

/** A format that somebody gave a letter, or took from it (`null`). */
interface Given {
  readonly value: unknown;
  /** Who, and their clock at that change. */
  readonly client: number;
  readonly clock: number;
  readonly at: number;
}

/**
 * Somebody breaks a line, and somebody else makes its end bold at that moment: the letters were written again in the new
 * line, and the format stays with the old ones. So each editor remembers who gave which format, by the number each letter
 * had at first, and whoever gave it brings it to the copies of those who had not seen it yet. Every editor that writes
 * letters again says what it had seen (`signed.ts`).
 */
export function createLooks(
  doc: Y.Doc,
  looking: Looking,
): {
  /** A change of this editor, before it is over. */
  note(tr: Y.Transaction): void;
  /** A change of others: what has to be done after it. */
  hear(tr: Y.Transaction): (() => void) | null;
  /** Somebody left: what they gave to letters of mine, and could not bring along any more. */
  left(): (() => void) | null;
} {
  const { meta, kinds, isMine, here, firstOf, copiesOf, heard, unsent, now } = looking;
  const own = doc.clientID;
  /** By the first number of the letter. */
  const given = new Map<string, Map<string, Given>>();
  let recent: readonly { readonly copy: Copy; readonly at: number }[] = [];
  const signing = signed(doc, meta, here, now);

  /** `writer`: who made this change, `null` when there were several. */
  const remember = (looks: readonly Made[], writer: number | null): void => {
    for (const { id, formats, by } of looks.slice(0, REMEMBERED)) {
      const name = nameOf(firstOf(id));
      const all = given.get(name) ?? new Map<string, Given>();
      // (Those that nobody touched for longest are the first to go.)
      given.delete(name);
      given.set(name, all);
      for (const [key, value] of Object.entries(formats)) {
        const client = by.get(key)?.client ?? writer;
        const last = all.get(key);
        // (Somebody else brought it along: it is still the one it was.)
        if (last && client !== own && isOne(last.value, value)) continue;
        if (client === null) all.delete(key);
        else all.set(key, { value, client, clock: Y.getState(doc.store, client) - 1, at: now() });
      }
    }
    for (const oldest of given.keys()) {
      if (given.size <= REMEMBERED) break;
      given.delete(oldest);
    }
  };
  /** Had whoever wrote this letter seen that change by then? */
  const saw = (copy: Id): ((of: Omit<Given, "value">) => boolean) => {
    const since = unsent() ?? Number.POSITIVE_INFINITY;
    const limit = now() - UNSIGNED_MS;
    return ({ client, clock, at }) => {
      if (client === copy.client) return true;
      const seen = seenOf(meta, copy, client);
      if (seen !== null) return clock < seen;
      return at < limit && !(client === own && clock >= since);
    };
  };
  /**
   * What these copies lack, and I have to bring to them: if I wrote the copy or gave the format. For others I do it
   * when neither of them is here any more, and I am the first of us.
   */
  const lacking = (copies: readonly Copy[]): readonly Look[] => {
    if (given.size === 0 || copies.length === 0) return [];
    const people = new Set([...here(), own]);
    // (Whoever wrote nothing yet may only be reading.)
    const first = Y.getState(doc.store, own) > 0 ? Math.min(...people) : null;
    const isMyTurn = (giver: number, writer: number): boolean =>
      writer === own || ([giver, writer].find((one) => people.has(one)) ?? first) === own;
    return copies.flatMap((copy) => {
      const isSeen = saw(copy);
      const out: Look[] = [];
      // (Also of letters that are gone again: who writes them once more does it from a copy that lacked it.)
      const end = Math.min(copy.clock + copy.length, Y.getState(doc.store, copy.client));
      for (let clock = copy.clock; clock < end; clock++) {
        const all = given.get(`${copy.of.client}-${copy.of.clock + clock - copy.clock}`);
        const formats: Record<string, unknown> = {};
        for (const [key, one] of all ?? []) {
          if (isSeen(one)) continue;
          if (isMyTurn(one.client, copy.client)) formats[key] = one.value;
          if (one.client !== own && copy.client !== own) signing.wait(one);
        }
        const id = { client: copy.client, clock };
        if (Object.keys(formats).length > 0 && letterAt(doc, id)) out.push({ id, formats });
      }
      return out;
    });
  };

  /**
   * Letters that somebody brought here from another line at the moment a format was given up to the end of this one.
   * They stand before its end, so they got it too. The end knows behind which letter it was put (`origin`): what stands
   * between was not there for whoever gave it.
   */
  const spread = (tr: Y.Transaction): readonly Made[] => {
    const isNew: Is = ({ id }) => isNewIn(tr, id);
    return textsIn(tr).flatMap((text) =>
      childrenOf(text).flatMap((end) => {
        const { content, id, deleted, origin } = end;
        if (deleted || !(content instanceof Y.ContentFormat)) return [];
        let found: Id[] = [];
        for (let at = end.left; at; at = at.left) {
          const isBehind = origin?.client !== at.id.client || origin.clock < at.id.clock;
          if (!isBehind && origin.clock < at.id.clock + at.length) break;
          if (at.deleted) continue;
          // (What stands behind a format of this kind got its look from there.)
          if (at.content instanceof Y.ContentFormat && at.content.key === content.key) found = [];
          if (!(at.content instanceof Y.ContentString) || !(isNew(at) || isNew(end))) continue;
          for (let i = 0; i < at.length; i++) {
            const letter = { client: at.id.client, clock: at.id.clock + i };
            const first = firstOf(letter);
            // (What is known of the letter itself says more.)
            const isKnown = given.get(nameOf(first))?.has(content.key) === true;
            if (first !== letter && !isKnown && !saw(letter)({ ...id, at: 0 })) found.push(letter);
          }
        }
        const formats = { [content.key]: content.value ?? null };
        return found.map((letter) => ({ id: letter, formats, by: new Map([[content.key, id]]) }));
      }),
    );
  };

  /** What an earlier session of this device gave while it was offline: this one does not remember it. */
  const earlier = (tr: Y.Transaction): readonly Look[] => {
    if (unsent() === null) return [];
    const texts = new Set<Y.XmlText>();
    Y.iterateDeletedStructs(tr, tr.deleteSet, (struct) => {
      if (struct instanceof Y.Item && struct.countable && struct.parent instanceof Y.XmlText)
        texts.add(struct.parent);
    });
    const was = wasIn(tr);
    const isOld: Is = ({ id }) => id.client !== own && isMine(id.client);
    return [...texts].flatMap((text) =>
      looksIn(
        text,
        was,
        (item) => was(item) && !isOld(item),
        (item) => Y.isDeleted(tr.deleteSet, item.id),
      ),
    );
  };
  const toCopies = (looks: readonly Look[]): readonly Look[] =>
    looks.flatMap(({ id, formats }) =>
      copiesOf(id)
        .filter((copy) => letterAt(doc, copy) !== null)
        .map((copy) => ({ id: copy, formats })),
    );
  const write = (looks: readonly Look[]): (() => void) | null =>
    looks.length === 0 ? null : () => writeLooks(doc, looks, kinds);

  /**
   * Of the formats that reached letters which are gone, those whose giver did not know that they are. (Who makes the rest
   * of a line bold writes the end of it behind the letters that are gone from it.)
   */
  const unknown = ({ id, formats, by }: Made): readonly Made[] => {
    const all = copiesOf(id);
    const later = all.slice(all.findIndex((copy) => nameOf(copy) === nameOf(id)) + 1);
    const own = Object.entries(formats).filter(([key]) => {
      const from = by.get(key);
      return from && later.length > 0 && !later.some((copy) => saw(from)({ ...copy, at: 0 }));
    });
    return own.length > 0 ? [{ id, formats: Object.fromEntries(own), by }] : [];
  };
  const isRecent = ({ at }: { readonly at: number }): boolean => at > now() - RECENT_MS;
  const noteRecent = (copies: readonly Copy[]): void => {
    if (copies.length > 0)
      recent = [...recent.filter(isRecent), ...copies.map((copy) => ({ copy, at: now() }))].slice(
        -RECENT,
      );
  };
  const recently = (): readonly Copy[] => recent.filter(isRecent).map(({ copy }) => copy);

  return {
    note(tr) {
      const keys = [...(tr.changed.get(meta as never) ?? [])] as readonly (string | null)[]; // as-ok: a map has keys
      const cuts = keys.filter((key) => key?.startsWith(CUT) === true);
      if (cuts.length > 0) {
        signing.sign(tr.beforeState.get(own) ?? 0);
        const copies = cuts.flatMap((key) => (key && readNote(key, meta.get(key))) || []);
        noteRecent(copies);
        const bring = write(lacking(copies.filter(({ client }) => client === own)));
        const bringNow = (): void => doc.transact(() => bring?.(), KEEPING);
        // (The editor does not hear what is written while it writes itself.)
        if (bring && tr.origin === KEEPING) bringNow();
        else if (bring) queueMicrotask(bringNow);
      }
      if (tr.origin === KEEPING) return;
      const looks = looksMade(tr);
      if (looks.length === 0) return;
      if (
        textsIn(tr).some((text) => childrenOf(text).some((item) => item.deleted && item.countable))
      )
        signing.sign(tr.beforeState.get(own) ?? 0);
      // A format that was only taken away writes nothing, and the others could not say whether they had seen it.
      if (Y.getState(doc.store, own) === (tr.beforeState.get(own) ?? 0))
        doc.transact(() => void meta.set(`${LOOK}${own}`, meta.get(`${LOOK}${own}`) ?? []));
      remember(looks, own);
    },
    hear(tr) {
      signing.meet();
      const writers = [...tr.afterState].flatMap(([client, clock]) =>
        clock > (tr.beforeState.get(client) ?? 0) ? [client] : [],
      );
      const writer = writers.length === 1 ? (writers[0] ?? null) : null;
      remember(looksMade(tr), writer);
      const late = looksLate(tr);
      for (const id of late.flatMap(({ formats }) => formats)) signing.wait(id);
      const people = here();
      const isLeft = ({ by }: Made): boolean =>
        [...by.values()].some(({ client }) => !people.has(client));
      const left = late.flatMap(({ made }) => made.filter(isLeft).flatMap(unknown));
      remember(left, writer);
      const tooMany = spread(tr);
      remember(tooMany, writer);
      for (const { by } of tooMany)
        for (const id of by.values()) if (id.client !== own) signing.wait(id);
      const copies = heard().filter(({ client }) => client !== own);
      noteRecent(copies);
      return write([
        ...tooMany.filter(({ by }) => [...by.values()].some(({ client }) => isMine(client))),
        ...toCopies(earlier(tr)),
        ...lacking(late.length > 0 ? recently() : copies),
      ]);
    },
    left: () => write(lacking(recently())),
  };
}

/** Give these letters the formats they do not have yet. */
function writeLooks(doc: Y.Doc, looks: readonly Look[], kinds: Kinds): void {
  const texts = new Map<Y.XmlText, Map<string, Formats>>();
  for (const { id, formats } of looks) {
    const text = letterAt(doc, id)?.parent;
    if (!(text instanceof Y.XmlText) || !(text.parent instanceof Y.XmlElement)) continue;
    const { nodeName } = text.parent;
    const fits = Object.entries(formats).filter(([name]) => kinds.allows(nodeName, name));
    if (fits.length === 0) continue;
    const all = texts.get(text) ?? new Map<string, Formats>();
    const key = `${id.client}-${id.clock}`;
    texts.set(text, all.set(key, { ...all.get(key), ...Object.fromEntries(fits) }));
  }
  for (const [text, all] of texts) {
    // Letters in a row with one look go together, and so both halves of a character of two units.
    const rows: { from: number; to: number; readonly formats: Formats; readonly name: string }[] =
      [];
    let at = 0;
    const look = new Map<string, unknown>();
    for (const { id, length, deleted, countable, content } of childrenOf(text)) {
      if (deleted) continue;
      if (content instanceof Y.ContentFormat) look.set(content.key, content.value);
      if (!countable) continue;
      for (let i = 0; i < length; i++, at++) {
        const own = Object.entries(all.get(`${id.client}-${id.clock + i}`) ?? {});
        const lacks = own.filter(([key, value]) => !isOne(look.get(key) ?? null, value));
        if (lacks.length === 0) continue;
        const formats = Object.fromEntries(lacks);
        const name = JSON.stringify(formats);
        const last = rows.at(-1);
        if (last?.to === at && last.name === name) last.to++;
        else rows.push({ from: at, to: at + 1, formats, name });
      }
    }
    for (const { from, to, formats } of rows) text.format(from, to - from, formats);
  }
}
