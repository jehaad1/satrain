import {
  BY_NUMBER,
  changesNothing,
  isRemote,
  movesPlaces,
  undoOf,
} from "../internal/transactions.ts";
import {
  type EditorState,
  Plugin,
  PluginKey,
  type ProseNode,
  type Transaction,
  undoDepth,
} from "../kernel/index.ts";
import { leftOf, takeByNumber } from "./by-number.ts";
import { type Delta, follow, type Letters, linesAt, SURE, touched } from "./follow.ts";
import { lastLook } from "./last-look.ts";
import { createLetterIds, type LetterIds } from "./letter-ids.ts";
import { inRuns } from "./letters.ts";
import { addedRanges, lettersOf } from "./ranges.ts";
import { onTop, type Step, sumOf } from "./steps.ts";
import { wordsBack } from "./words-back.ts";

interface Numbered {
  readonly ids: LetterIds;
  readonly done: readonly Step[];
  readonly undone: readonly Step[];
  /** Lines that others took away, the last ones first: with their undo the letters come back as the ones they were. */
  readonly gone: readonly Letters[];
}

/** So many of them are kept. */
const GONE = 400;

const key = new PluginKey<Numbered>("satrainLetters");

/** On what is added to an undo: so many letters and blocks of others were missing after all, and were put back. */
export const LAST_LOOK_META = "satrain:lastLook";

/** The numbers of the letters in this editor, `null` when nobody else can write here. */
export const letterIdsOf = (state: EditorState): LetterIds | null =>
  key.getState(state)?.ids ?? null;

function next(tr: Transaction, value: Numbered, old: EditorState, now: EditorState): Numbered {
  const { ids, done, undone, gone } = value;
  const kind = undoOf(tr);
  if (kind) {
    const from = kind === "undo" ? done : undone;
    const last = from.at(-1);
    // (A step whose block is gone does nothing, and leaves nothing to redo.)
    const sum = last && tr.docChanged ? sumOf(ids, last) : null;
    const lines = sum ? notThere(old.doc, ids, sum.lines) : [];
    const change = tr.docChanged ? follow(ids, tr, lines, true, undefined, sum?.wrote) : null;
    if (kind === "undo") {
      // (Letters that somebody took away may come back later. A redo does not write them, but they are its own again.)
      const away = sum ? missing(old.doc, ids, sum.wrote) : [];
      const delta = change ? [[{ ...change, away }]] : [];
      return { ...value, done: done.slice(0, -1), undone: [...undone, ...delta] };
    }
    // (Also those that are there already, and those it had no place for: the line that somebody took away may come back
    // with them. They are its letters all the same, and the next undo takes them.)
    const back = sum ? [...sum.took, ...sum.away] : [];
    const delta = change ? [[{ ...change, wrote: [...change.wrote, ...back] }]] : [];
    return { ...value, done: [...done, ...delta], undone: undone.slice(0, -1) };
  }
  const isTheirs = isRemote(tr);
  const delta = isTheirs ? followTheirs(value, tr) : follow(ids, tr);
  // (It is no step for the history either, and what could be redone still can.)
  if (changesNothing(tr)) return value;
  if (isTheirs) {
    const all = withWords(ids, delta.grew);
    return {
      ids,
      done: all(done),
      undone: all(undone),
      gone: [...delta.took, ...gone].slice(0, GONE),
    };
  }
  const first = tr.getMeta("appendedTransaction") as Transaction | undefined; // as-ok: set by the engine
  const answer = undoOf(first);
  if (answer === "undo") return { ...value, undone: onTop(undone, delta) };
  if (answer === "redo") return { ...value, done: onTop(done, delta) };
  if ([tr, first].some((one) => one?.getMeta("addToHistory") === false)) return value;
  const [was, is] = [undoDepth(old), undoDepth(now)];
  const all = is === was && done.length > 0 ? onTop(done, delta) : [...done, [delta]];
  return { ...value, done: all.slice(-Math.max(1, is)), undone: [] };
}

/** The steps, and whoever wrote a thing that became words has written all of its letters. */
const withWords =
  (ids: LetterIds, grew: Delta["grew"]) =>
  (steps: readonly Step[]): readonly Step[] => {
    if (!grew?.size) return steps;
    return steps.map((step) =>
      step.map((delta) => ({
        ...delta,
        wrote: delta.wrote.flatMap((id) => [id, ...(grew.get(ids.now(id)) ?? [])]),
      })),
    );
  };

/** A change of others: letters of before that it brings back into their line have the numbers they had. */
const followTheirs = ({ ids, gone }: Numbered, tr: Transaction): Delta =>
  follow(ids, tr, backIn(tr, ids, gone), false);

/** The numbers after a change of others that is not in the editor yet: the caret goes along by them. */
export function numbersWith(before: EditorState, tr: Transaction): LetterIds | null {
  const value = key.getState(before);
  if (value && tr.docChanged) followTheirs(value, tr);
  return value?.ids ?? null;
}

/** What was in the lines that this change wrote in, each letter once, and what comes back in another line. */
function backIn(tr: Transaction, ids: LetterIds, gone: readonly Letters[]): readonly Letters[] {
  if (gone.length === 0) return gone;
  const lines = new Set(linesAt(tr.doc, touched(tr).now).map(({ line }) => line));
  const seen = new Set<number>();
  const once = (id: number | null): number | null => {
    if (id === null || seen.has(id)) return null;
    seen.add(id);
    return id;
  };
  const own = gone
    .filter(({ line }) => line !== null && lines.has(line))
    .map((one) => ({ ...one, ids: one.ids.map(once) }));
  const others = notThere(tr.doc, ids, inAnother(tr, gone));
  return [...own, ...others.map((one) => ({ ...one, ids: one.ids.map(once) }))];
}

/**
 * Words that went with one line and come back in another: somebody broke a line, somebody else erased its end, and then
 * both took that back in the order in which they had done it. They are given as words of the line they are in now.
 */
function inAnother(tr: Transaction, gone: readonly Letters[]): readonly Letters[] {
  const out: Letters[] = [];
  for (const { from, to } of addedRanges(tr.mapping))
    for (const { node, start, line } of linesAt(tr.doc, [{ from, to }])) {
      const [first, last] = [Math.max(0, from - start), Math.min(node.content.size, to - start)];
      if (last - first < SURE) continue;
      const words = lettersOf(node, first, last);
      for (const one of gone) {
        if (one.line === line) continue;
        for (const run of inRuns(one.ids.flatMap((id, i) => (id === null ? [] : [i])))) {
          const lost = one.text.slice(run.from, run.to);
          if (lost.length < SURE || !(words.includes(lost) || lost.includes(words))) continue;
          const at = words.includes(lost) ? run.from : run.from + lost.indexOf(words);
          const end = at + Math.min(lost.length, words.length);
          out.push({ ...one, line, ids: one.ids.map((id, i) => (i >= at && i < end ? id : null)) });
        }
      }
    }
  return out;
}

/** Those of the letters that are nowhere on the page. */
function notThere(doc: ProseNode, ids: LetterIds, lines: readonly Letters[]): readonly Letters[] {
  const wanted = new Set(lines.flatMap((line) => line.ids));
  if (lines.length === 0) return lines;
  doc.descendants((node) => {
    // (A line without numbers was never touched.)
    if (node.isTextblock && ids.has(node)) for (const id of ids.of(node)) wanted.delete(id);
    return !node.isTextblock;
  });
  return lines.map((line) => ({
    ...line,
    ids: line.ids.map((id) => (wanted.has(id) ? id : null)),
  }));
}

/** The same for letters of any line. */
const missing = (doc: ProseNode, ids: LetterIds, all: ReadonlySet<number>): readonly number[] =>
  notThere(doc, ids, [{ line: null, text: "", ids: [...all] }]).flatMap((line) =>
    line.ids.filter((id) => id !== null),
  );

/**
 * Puts an undo or a redo right when others write here too (`wordsBack`), and looks once more if nothing of theirs is
 * missing (`lastLook`). Both are part of the same step of the undo.
 */
export function undoLetters(): Plugin {
  const ids = createLetterIds();
  return new Plugin<Numbered>({
    key,
    // (`features/history` asks this when the library finds nothing to do.)
    isLeftToUndo(state: EditorState, kind: "undo" | "redo"): boolean {
      const value = key.getState(state);
      const last = (kind === "undo" ? value?.done : value?.undone)?.at(-1);
      if (!value || !last) return false;
      const { ids } = value;
      const step = sumOf(ids, last);
      return (
        leftOf({ ids, step }, state.doc).length > 0 ||
        // (Somebody moved their line before they saw my undo: the redo has nothing to write, and they are its letters.)
        (kind === "redo" && missing(state.doc, ids, step.took).length < step.took.size)
      );
    },
    state: {
      init: () => ({ ids, done: [], undone: [], gone: [] }),
      apply: (tr, value, old, now) =>
        tr.docChanged || undoOf(tr) ? next(tr, value, old, now) : value,
    },
    appendTransaction(trs, before, state) {
      const at = trs.findIndex((tr) => undoOf(tr) !== null);
      const undone = trs[at];
      if (at !== 0 || !undone) return null;
      const value = key.getState(before);
      const last = (undoOf(undone) === "undo" ? value?.done : value?.undone)?.at(-1);
      if (!value || !last) return null;
      const { ids } = value;
      const all = trs.filter(movesPlaces);
      const maps = all.slice(1).map((one) => one.mapping);
      const what = {
        before: before.doc,
        undone,
        since: (pos: number, side: number) => maps.reduce((to, map) => map.map(to, side), pos),
        ids,
        step: sumOf(ids, last),
      };
      const { tr } = state;
      if (undone.getMeta(BY_NUMBER)) takeByNumber(what, tr);
      else wordsBack(what, tr);
      const found = lastLook(what, all, tr);
      if (found > 0) tr.setMeta(LAST_LOOK_META, found);
      return tr.docChanged ? tr : null;
    },
  });
}
