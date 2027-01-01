import * as Y from "yjs";
import type { Id, Say } from "./words/again.ts";
import {
  addedElements,
  childrenOf,
  deletedLines,
  deletedTexts,
  elementWith,
  type Kinds,
  lineIn,
  nameOf,
  noteGone,
  type Which,
} from "./words/blocks.ts";
import { KEEPING } from "./words/copies.ts";
import {
  bringBack,
  cellBack,
  followLetters,
  followLine,
  homeOf,
  moveIn,
  WORTH_KEEPING,
} from "./words/homes.ts";
import { createLate, itemAt, lettersIn } from "./words/late.ts";
import { holds, type Letters, lettersEver, lettersOf, putBack } from "./words/letters.ts";
import { createLooks } from "./words/looks.ts";
import type { Copy } from "./words/notes.ts";
import {
  around,
  clientIn,
  isInOneOf,
  isNamed,
  noteAuthors,
  type Seen,
  undoneIn,
  type Went,
  wentIn,
} from "./words/seen.ts";
import { type Twice, twiceBack } from "./words/twice.ts";

/** An undo does not say what it had seen: letters younger than this may not have been there yet, ms. */
const FRESH_MS = 10_000;
/** So long the letters of a block wait for its copy, ms: it may come with the next message. */
const WAITING_MS = 60_000;
const SEEN = "seen:";
/** The same for each of the last deletes, with the blocks that went: `went:<client>:<n>`, the names used in turn. */
const WENT = "went:";
const WENT_NOTES = 32;
/** So many blocks may share a note: what somebody deletes one after the other, having heard nothing new in between. */
const TOGETHER = 16;
/** So many of these notes stay of people who left, the newest: somebody who is away may still bring words for them. */
const LEFT = 64;
/** So many blocks of one change are named, else it stands for all it deleted; so many authors in the note for all. */
const NAMED = 64;
/** So many blocks that went with an undo are named in a note, those of the last undos too: several may come at once. */
const UNDONE = 64;

/** What the person who deleted cannot have seen. */
interface Unseen {
  readonly keep: Which;
  /** Had they seen this letter, whoever wrote it? */
  readonly saw: Which;
  /** Did they delete this letter, here or where it was before? */
  readonly took: (id: Id) => boolean;
  /** Is it certain, or may some of it be in the copy? */
  readonly known: boolean;
}

/** Options of {@link keepWriting}. */
export interface KeepWritingOptions {
  /** The first of my changes that the server does not have yet; `null` when it has them all. */
  readonly unsent: () => number | null;
  /** Where each editor writes down what it had seen when it deleted. */
  readonly meta: Y.Map<unknown>;
  /** The people here now; what others left in `meta` goes. */
  readonly here: () => ReadonlySet<number>;
  /** What a change says it wrote again somewhere else: those letters are there. */
  readonly copied?: (tr: Y.Transaction) => Which;
  /** The letter that this one was at first. */
  readonly firstOf?: (id: Id) => Id;
  /** Where a letter that is gone was written again, asked after `copied`. */
  readonly whereNow?: (id: Id) => Id | null;
  /** The letter as it was at first, and each time it was written again. */
  readonly copiesOf?: (id: Id) => readonly Id[];
  /** What I took away because it was there twice. */
  readonly twice?: Twice;
  /** Who wrote letters again somewhere else, the last of them. */
  readonly movers?: () => Iterable<number>;
  /** The copies that the change heard last has told of. */
  readonly heard?: () => readonly Copy[];
  /** Told which letters are written again. */
  readonly say?: Say;
  readonly kinds?: Kinds;
  /** Earlier sessions of this device: what they wrote offline is mine too. */
  readonly own?: ReadonlySet<number>;
  /** Told when bringing words back failed. The change itself goes on to the editor. */
  readonly onError?: (error: unknown) => void;
  readonly now?: () => number;
}

const NO_KINDS: Kinds = {
  isInline: () => false,
  isWhole: () => false,
  allows: () => true,
  holds: () => true,
  wordsOf: () => "",
};

/**
 * Yjs has no "move": a moved or converted block is deleted and written again somewhere else, from what its mover saw.
 * What another person wrote in it at that moment is deleted with it and was lost, a letter on a good line and a page
 * after an hour offline. So whoever deletes writes down what they had seen, and each editor looks after its own words:
 * they are put into the copy (the block with the same id) before anybody sees it without them. A block that is gone
 * altogether comes back if more than a word or two was written in it unseen, or if it was moved into something that
 * somebody else deleted. When it went with an undo, one letter is enough: nobody meant to take that away.
 */
export function keepWriting(
  doc: Y.Doc,
  fragment: Y.XmlFragment,
  options: KeepWritingOptions,
): {
  deleting(elements: readonly unknown[], isUndo?: boolean): void;
  /** Somebody left: what they wrote into a block I had removed may be waiting for them. */
  left(): void;
  /** The ids of blocks that were deleted while this editor was here, also if they are there again. */
  readonly gone: ReadonlySet<string>;
  destroy(): void;
} {
  const now = options.now ?? Date.now;
  const { meta, say = () => undefined, whereNow = () => null, kinds = NO_KINDS } = options;
  const firstOf = options.firstOf ?? ((id: Id): Id => id);
  const copiesOf = options.copiesOf ?? ((id: Id): readonly Id[] => [id]);
  const isMine = (client: number): boolean =>
    client === doc.clientID || options.own?.has(client) === true;
  /** My clock at some moments of the last seconds, oldest first. */
  const history: { readonly at: number; readonly clock: number }[] = [
    { at: now(), clock: Y.getState(doc.store, doc.clientID) },
  ];
  const freshSince = (): number => {
    const limit = now() - FRESH_MS;
    while (history[1] && history[1].at <= limit) history.shift();
    return history[0]?.clock ?? 0;
  };
  /** Letters whose block was not there any more, for when it or the line it was joined with comes back. */
  const waiting = new Map<
    string,
    { readonly letters: Letters; readonly known: boolean; readonly until: number }
  >();

  /** What the person who deleted cannot have seen. */
  const unseenIn = (
    tr: Y.Transaction,
  ): {
    readonly of: (type: Y.XmlElement | Y.XmlText) => Unseen;
    /** Did they say what they had seen? */
    readonly isNoted: boolean;
    readonly isUndone: (line: Y.XmlElement) => boolean;
  } => {
    const keys = [...(tr.changed.get(meta as never) ?? [])] as readonly (string | null)[]; // as-ok: a map has keys
    const notes = (kind: string): readonly unknown[] =>
      keys.flatMap((k) => (k?.startsWith(kind) ? [meta.get(k)] : []));
    const seen = notes(SEEN).filter((v): v is Seen => typeof v === "object" && v !== null);
    const went = notes(WENT).flatMap(wentIn);
    const named = went.flatMap(({ of }) => (of === true ? [] : [of]));
    const undone = seen.map(undoneIn);
    const isUndone = (line: Y.XmlElement): boolean =>
      undone.some((all) => all === true || isInOneOf(line._item, all));
    const isNoted = seen.length + went.length > 0;
    const since = Math.min(freshSince(), options.unsent() ?? Number.POSITIVE_INFINITY);
    const by = (all: readonly Seen[]): Unseen => {
      const had: Which = (client, clock) =>
        clock < Math.min(...all.map((seen) => Number(seen[client] ?? 0)));
      const hadFirst: Which = (client, clock) => {
        const first = firstOf({ client, clock });
        return had(first.client, first.clock);
      };
      const took = (id: Id): boolean => {
        // (Where it was before that does not count: somebody had taken it out of there already.)
        const copy = copiesOf(id).findLast((one) => had(one.client, one.clock));
        const item = copy ? itemAt(doc, copy) : null;
        // (Written again where it was: I had undone it and brought it back, and for them the line was without it.)
        const isBack = item?.parent === itemAt(doc, id)?.parent;
        return !isBack && named.some((of) => isInOneOf(item, of));
      };
      return {
        saw: (client, clock) => had(client, clock) || hadFirst(client, clock),
        took,
        keep: (client, clock) => {
          if (had(client, clock)) return false;
          if (isMine(client)) return true;
          // Written again by a repair: mine all the same, unless they deleted it where they had seen it before.
          const id = { client, clock };
          return isMine(firstOf(id).client) && !(hadFirst(client, clock) && took(id));
        },
        // Several people deleted: the one who had seen the least decides, so some of it may be in the copy.
        known: all.length === 1,
      };
    };
    const recent: Unseen = {
      keep: (client, clock) => {
        if (client === doc.clientID) return clock >= since;
        const first = firstOf({ client, clock });
        return first.client === doc.clientID && first.clock >= since;
      },
      saw: () => true,
      took: () => false,
      known: false,
    };
    const rest = seen.length > 0 ? by(seen) : recent;
    const whole = went.filter(({ of }) => of === true).map((note) => note.seen);
    return {
      // By the note that names it, or else the nearest block around it. (One of an older editor names none.)
      of(type) {
        for (let at = type._item; at; at = around(at)) {
          const { id } = at;
          const its = went.filter(({ of }) => of !== true && isNamed(of, id));
          if (its.length > 0) return by([...its.map((note) => note.seen), ...whole]);
        }
        return whole.length > 0 ? by([...whole, ...seen]) : rest;
      },
      isNoted,
      isUndone,
    };
  };

  /** My letters in a text that went while its line is still there: they go beside those they were written beside. */
  const lettersBack = (tr: Y.Transaction, text: Y.XmlText, keep: Which): (() => void) | null => {
    const line = text.parent as Y.XmlElement; // as-ok: only those in a line are asked for
    const items = childrenOf(text);
    const which: Which = (client, clock) =>
      items.some(
        ({ id, length }) => id.client === client && clock >= id.clock && clock < id.clock + length,
      ) && keep(client, clock);
    const letters = lettersOf(tr, line, which);
    if (!letters.keep.includes(true)) return null;
    return (
      followLine(tr, line, which, whereNow, say, kinds) ??
      (() => putBack(line, letters, true, say, kinds))
    );
  };

  /** The authors of an earlier note of mine, and how much of theirs I have now. */
  const known = (note: unknown): Record<string, number> => {
    const authors = typeof note === "object" && note !== null ? Object.keys(note) : [];
    const numbers = authors.map(Number).filter(Number.isSafeInteger).slice(-NAMED);
    return Object.fromEntries(numbers.map((client) => [client, Y.getState(doc.store, client)]));
  };

  /** What to do for the letters that wait, now that these blocks were written. */
  const waitingBack = (copyOf: (id: string) => Y.XmlElement | undefined): readonly (() => void)[] =>
    [...waiting].flatMap(([id, { letters, known: sure, until }]) => {
      const copy = copyOf(id);
      // Or it was joined with a line that went as well, and that one is written again by now.
      const job = copy
        ? () => putBack(lineIn(copy, kinds), letters, sure, say, kinds)
        : followLetters(doc, letters, whereNow, say, kinds);
      if (job || until < now()) waiting.delete(id);
      return job ? [job] : [];
    });

  const late = createLate(doc, fragment, {
    isMine,
    firstOf,
    whereNow,
    copiesOf,
    say,
    kinds,
    here: options.here,
  });
  /** The elements I removed, here or in an earlier session. */
  const readNotes = (): void => {
    for (const name of meta.keys())
      if (name.startsWith(WENT) && isMine(clientIn(name)))
        for (const { of } of wentIn(meta.get(name))) if (of !== true) late.removed(of);
  };
  readNotes();
  const looks = createLooks(doc, {
    meta,
    isMine,
    firstOf,
    copiesOf,
    here: options.here,
    heard: options.heard ?? (() => []),
    unsent: options.unsent,
    kinds,
    now,
  });
  const write = (work: readonly (() => void)[]): void => {
    if (work.length > 0)
      doc.transact((next) => {
        next.meta.set("addToHistory", false);
        for (const job of work) job();
      }, KEEPING);
  };

  /** What is done for those who are away. It may write the block again that letters of mine wait for. */
  const writeLate = (tr: Y.Transaction): void => {
    const { twice = new Map(), heard: told = () => [] } = options;
    write(twiceBack(tr, fragment, { twice, heard: told(), firstOf, whereNow, say, kinds }));
    const work = late.work(tr);
    write(work);
    if (work.length > 0) write(waitingBack((id) => elementWith(fragment, id, kinds)));
  };

  const gone = new Set<string>();
  const hear = (tr: Y.Transaction): void => {
    noteGone(tr, gone, kinds);
    if (tr.local === false) heard = true;
    if (tr.local) {
      history.push({ at: now(), clock: Y.getState(doc.store, doc.clientID) });
      looks.note(tr);
      return;
    }
    // First of all: whose letters these are, and which are somewhere else by now, is said in the same message.
    const copied = options.copied?.(tr) ?? (() => false);
    late.arrive(tr);
    const look = looks.hear(tr);
    const lost = deletedLines(tr, fragment, kinds);
    const texts = deletedTexts(tr, fragment);
    if (lost.length === 0 && texts.length === 0 && waiting.size === 0) {
      if (look) write([look]);
      writeLate(tr);
      return;
    }
    const unseen = unseenIn(tr);
    const lostOf = (type: Y.XmlElement | Y.XmlText): Unseen => {
      const its = unseen.of(type);
      return { ...its, keep: (client, clock) => its.keep(client, clock) && !copied(client, clock) };
    };
    const copies = addedElements(tr, fragment, kinds);
    const work: (() => void)[] = [];
    const housed = new Set<Y.XmlElement>();
    const cells = new Map<Y.XmlElement, Y.XmlElement>();
    work.push(...waitingBack((id) => copies.get(id)));
    /** What to do when the block it was is nowhere on the page. */
    const withoutCopy = (
      line: Y.XmlElement,
      letters: Letters,
      its: Unseen & { readonly moved: boolean; readonly count: number },
    ): (() => void) | null => {
      // I only moved it, and they deleted it where it was before.
      const words = its.moved ? [...lettersIn(line, kinds)] : [];
      if (words.length > 0 && words.every(its.took)) return null;
      const home = homeOf(line, copies);
      const isSomewhere = home?.child === line;
      const cell = its.moved && !isSomewhere && isSomething(line, letters, kinds);
      const back = cell ? cellBack(tr, line, cells, say) : null;
      if (back) return back;
      if (home) return () => moveIn(tr, home, housed, say);
      if (!its.moved) {
        const ever = lettersEver(tr, line, its.keep, whereNow);
        const joined = followLetters(doc, ever, whereNow, say, kinds);
        if (joined) return joined;
      }
      // Letters they know and did not delete, which I only brought here, are not theirs to take: all of them come back.
      const isBrought = letters.ids.some(
        (id, i) => letters.keep[i] && its.saw(id.client, id.clock) && !its.took(id),
      );
      const isLittle = !isBrought && !unseen.isUndone(line) && holds(letters, its.saw);
      const enough = isLittle ? WORTH_KEEPING : 1;
      if (its.moved ? isSomething(line, letters, kinds) : its.count >= enough)
        return () => bringBack(tr, fragment, line, kinds, say);
      const id = nameOf(line);
      if (id !== null) waiting.set(id, { letters, known: its.known, until: now() + WAITING_MS });
      return null;
    };
    /** What to do about a line that went, `null` when nothing of mine was in it that the other person had not seen. */
    const lineBack = (line: Y.XmlElement): (() => void) | null => {
      const unseenHere = lostOf(line);
      const { keep, known } = unseenHere;
      const moved = isNew(line, keep);
      const letters = lettersOf(tr, line, keep);
      const count = letters.keep.filter(Boolean).length;
      if (!moved && count === 0 && !letters.formats?.size) return null;
      const id = nameOf(line);
      const near = copies.get(id ?? "");
      // Where the letters around mine are says more than an id, which another block may have as well.
      const joined = near || moved ? null : followLetters(doc, letters, whereNow, say, kinds);
      if (joined) return joined;
      // The copy may have come with the message before this one.
      const copy = near ?? elementWith(fragment, id, kinds);
      // A line that I wrote again myself has the old letters too, as new ones.
      if (copy) return () => putBack(lineIn(copy, kinds), letters, known && !moved, say, kinds);
      return withoutCopy(line, letters, { ...unseenHere, moved, count });
    };
    for (const line of lost) {
      const job = lineBack(line);
      if (job) work.push(job);
    }
    // (Without a note it is not known what somebody took out on purpose: older editors write none for a text.)
    for (const text of unseen.isNoted ? texts : []) {
      const job = lettersBack(tr, text, lostOf(text).keep);
      if (job) work.push(job);
    }
    // (Mine first: what the writer does here is more exact than what is done for them.)
    write(work);
    if (look) write([look]);
    writeLate(tr);
  };
  /** Did a change of others come since my last note began? */
  let heard = false;
  /** An error in here would keep Yjs from telling the editor what changed: its page would not be the document any more. */
  const safe =
    (work: (tr: Y.Transaction) => void) =>
    (tr: Y.Transaction): void => {
      try {
        work(tr);
      } catch (cause) {
        if (!options.onError) throw cause;
        options.onError(cause);
      }
    };
  const lookAt = safe(hear);
  doc.on("beforeObserverCalls", lookAt);
  meta.observe(readNotes);

  let noted: Record<string, number> = {};
  let undone: number[] = [];
  let named: number[] = [];
  /** The note of the last deletes, while nothing new was heard: what I had seen is the same for all of them. */
  let same: { readonly of: readonly number[]; readonly seen: Seen } | null = null;
  let turn = 0;
  const nextNote = (): void => {
    turn = (turn + 1) % WENT_NOTES;
    same = null;
    heard = false;
  };
  const forget = (): void => {
    if (named.length > TOGETHER * 2) nextNote();
    else if (named.length > 0)
      same = { of: [...(same?.of ?? []), ...named], seen: { ...same?.seen, ...noted } };
    noted = {};
    undone = [];
    named = [];
  };
  /** Of those who left, only the newest notes stay. */
  const forgetLeft = (): void => {
    const here = options.here();
    const left = [...meta.keys()].filter((key) => key.startsWith(WENT) && !here.has(clientIn(key)));
    const at = (key: string): number =>
      Number((meta.get(key) as Partial<Went> | undefined)?.at) || 0; // as-ok: checked by Number
    const old = left.sort((a, b) => at(b) - at(a)).slice(LEFT);
    for (const key of old) meta.delete(key);
    const stay = new Set(left.slice(0, LEFT).map(clientIn));
    for (const key of [...meta.keys()])
      if (/^(seen|look):/.test(key) && !here.has(clientIn(key)) && !stay.has(clientIn(key)))
        meta.delete(key);
  };
  doc.on("beforeTransaction", forget);
  return {
    gone,
    deleting(elements, isUndo = false) {
      const movers = [...(options.movers?.() ?? [])];
      for (const element of elements) {
        if (!(element instanceof Y.XmlElement || element instanceof Y.XmlText)) continue;
        noteAuthors(element, noted, doc.store, movers);
        const id = element._item?.id;
        if (id) named.push(id.client, id.clock);
        if (id && element instanceof Y.XmlElement) late.removed([id.client, id.clock]);
        if (isUndo && id && element instanceof Y.XmlElement) undone.push(id.client, id.clock);
      }
      forgetLeft();
      if (named.length > 0 && (heard || (same && same.of.length + named.length > TOGETHER * 2)))
        nextNote();
      const mineKey = `${SEEN}${doc.clientID}`;
      const last = meta.get(mineKey);
      const before = undoneIn(last);
      const all = [...undone, ...(before === true ? [] : before)].slice(0, UNDONE * 2);
      const mine = undone.length > UNDONE * 2 ? true : all;
      // Of the authors in what I deleted before, too: of several deletes that come at once this note is the last.
      const seen = { ...known(last), ...noted };
      meta.set(mineKey, mine === true || mine.length > 0 ? { ...seen, undone: mine } : seen);
      meta.set(`${WENT}${doc.clientID}:${turn}`, {
        of: named.length > NAMED * 2 ? true : [...(same?.of ?? []), ...named],
        seen: { ...same?.seen, ...noted },
        at: Math.round(now() / 1000),
      });
    },
    left() {
      const look = looks.left();
      if (look) write([look]);
      if (late.waits()) doc.transact(safe(writeLate), KEEPING);
    },
    destroy() {
      late.destroy();
      doc.off("beforeObserverCalls", lookAt);
      meta.unobserve(readNotes);
      doc.off("beforeTransaction", forget);
    },
  };
}

const isNew = ({ _item }: Y.XmlElement, which: Which): boolean =>
  _item !== null && which(_item.id.client, _item.id.clock);
const isSomething = (line: Y.XmlElement, { text }: Letters, { isWhole }: Kinds): boolean =>
  text !== "" || isWhole(line.nodeName);
