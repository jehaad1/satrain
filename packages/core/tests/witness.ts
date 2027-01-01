import type { JSONObject, SatrainEditor } from "../src/index.ts";
import { undoOf } from "../src/internal/transactions.ts";
import {
  type ProseNode,
  redoDepth,
  type Slice,
  type Transaction,
  undoDepth,
} from "../src/kernel/index.ts";
import { LAST_LOOK_META } from "../src/sync/undo-letters.ts";
import { OPS } from "./structure-ops.ts";
import { behindCaret } from "./undo-cases.ts";

/** What people do between two undos: every change of the structure, and no copies (a letter is there once). */
const CHANGES = [
  ...["enter", "join", "moveBlock", "moveTop", "remove", "heading", "bullets", "tasks", "indent"],
  ...["sink", "lift", "quote", "callout", "toggle", "bold", "table", "row", "column", "dropRow"],
  ...["dropColumn", "moveRow", "sort", "erase"],
] as const;

/** Whoever does one of these means the block to go. Every other change only makes something else of it. */
const DELETES: ReadonlySet<string> = new Set(["remove", "erase", "dropRow", "dropColumn"]);

const lettersIn = (e: SatrainEditor): Set<string> =>
  new Set([...e.tiptap.state.doc.textContent].filter((c) => c >= "\u4e00"));

/**
 * A toggle out of a line of the page itself. In an item the engine has to add an empty line before it, so the toggle is
 * not the block it was made of: when somebody else then moves it, an undo writes the line a second time. Nothing is
 * lost, and it is a known limit (`docs/internals/collaboration.md`).
 */
function makeToggle(e: SatrainEditor, rand: () => number): void {
  const lines = e.blocks.list({ depth: 0 }).filter((b) => b.type === "paragraph");
  const line = lines[Math.floor(rand() * lines.length)];
  e.tiptap.state.doc.forEach((node, pos) => {
    if (line && node.attrs["id"] === line.id) e.selection.set(pos + 1);
  });
  if (line) e.commands.insertToggle();
}

/** A page in short, with the ends of the ids. */
const shown = (node: ReturnType<SatrainEditor["tiptap"]["state"]["doc"]["child"]>): string => {
  if (node.isTextblock) return `${String(node.attrs["id"] ?? "").slice(-3)}"${node.textContent}"`;
  const inside: string[] = [];
  node.forEach((child) => void inside.push(shown(child)));
  return `${node.type.name}${String(node.attrs["id"] ?? "").slice(-3)}(${inside.join(" ")})`;
};

/** How often each letter is in a text. */
function countOf(text: string): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const c of text) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}

const idsIn = (e: SatrainEditor): Set<string> => {
  const out = new Set<string>();
  e.tiptap.state.doc.descendants((node) => {
    if (typeof node.attrs["id"] === "string") out.add(node.attrs["id"]);
  });
  return out;
};

/** Every letter of a page with the blocks it is in. */
function whereIn(doc: ProseNode): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, readonly string[]>();
  const walk = (node: ProseNode, around: readonly string[]): void => {
    const id: unknown = node.attrs["id"];
    const all = typeof id === "string" ? [...around, id] : around;
    if (node.isTextblock) {
      for (const c of node.textContent) if (c >= "\u4e00") out.set(c, all);
    } else for (const child of node.children) walk(child, all);
  };
  walk(doc, []);
  return out;
}

/**
 * The page with letters of which each is there once, so that also those that nobody of these people wrote can be
 * followed. With ordinary words the same letters stand in many places, and that is a test of its own.
 */
export function withLettersApart(page: JSONObject): JSONObject {
  let next = 0xac00;
  const walk = (value: unknown, key: string): unknown => {
    if (Array.isArray(value)) return value.map((one) => walk(one, ""));
    if (typeof value === "string" && key === "text")
      return Array.from(value, () => String.fromCharCode(next++)).join("");
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([k, one]) => [k, walk(one, k)]));
  };
  return walk(page, "") as JSONObject; // as-ok: the same shape
}

/** Follows every letter: who wrote it, and who took it away on purpose. `start` is the text of the page. */
export function createWitness(rand: () => number, log: string[], start = "") {
  // Nothing these people do copies a word: no letter is there more often than on the first page.
  const atFirst = countOf(start);
  const doubled = (now: string): string[] =>
    [...countOf(now)].flatMap(([c, n]) => (n > (atFirst.get(c) ?? 1) ? [c] : []));
  let next = 0x4e00;
  const author = new Map<string, number>();
  const erased = new Map<string, Set<number>>();
  /** Letters that somebody took away on their own page, by whatever they did. */
  const away = new Set<string>();
  /**
   * Blocks that somebody deleted, and not by an undo. A few letters that somebody else was writing in one at that very
   * moment go with it (`collab/src/keep-writing.ts`), and that is meant.
   */
  const deleted = new Set<string>();
  const wentAlong = new Set<string>();
  const problems: string[] = [];
  const text = (e: SatrainEditor): string => e.tiptap.state.doc.textContent;

  const write = (e: SatrainEditor, who: number): void => {
    const places: number[] = [];
    e.tiptap.state.doc.descendants((node, pos) => {
      if (node.isTextblock) for (let i = 0; i <= node.content.size; i++) places.push(pos + 1 + i);
    });
    const at = places[Math.floor(rand() * places.length)];
    if (at === undefined) return;
    e.selection.set(at);
    for (let i = 0; i < 1 + Math.floor(rand() * 4); i++) {
      const letter = String.fromCharCode(next++);
      author.set(letter, who);
      e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(letter));
    }
  };

  /**
   * Yjs has no "move": a line that two people take somewhere at once is there twice until a repair, and in doubt it
   * stays so. Who removed one of the two and undoes it has both again, and that is right.
   */
  const twiceByMerge = new Set<string>();
  let undoing = false;
  /** The change that somebody makes right now, or made last. */
  let doing = "";
  const watch = (e: SatrainEditor): void => {
    e.subscribe(() => {
      if (!undoing) for (const letter of doubled(text(e))) twiceByMerge.add(letter);
    });
  };

  /**
   * The last look after an undo (`sync/last-look.ts`) hides a fault of the undo itself, so whenever it had to put
   * something back that is a problem too, although nothing is lost.
   */
  let looks = 0;
  const isShown = Boolean(process.env["SATRAIN_FUZZ_SHOW"]);
  const watchNet = (e: SatrainEditor, who: number): void => {
    e.tiptap.on("transaction", ({ transaction, appendedTransactions }) => {
      if (isShown && [transaction, ...appendedTransactions].some((tr) => tr.docChanged))
        log.push(`\n${who}${isOthers(transaction) ? "<" : "="} ${shown(e.tiptap.state.doc)}\n`);
      if (isOthers(transaction) && transaction.docChanged) {
        const now = transaction.doc.textContent;
        for (const [letter, blocks] of whereIn(transaction.before))
          if (!now.includes(letter) && blocks.some((id) => deleted.has(id))) wentAlong.add(letter);
      }
      for (const tr of [transaction, ...appendedTransactions]) {
        const found: unknown = tr.getMeta(LAST_LOOK_META);
        if (found === undefined) continue;
        looks++;
        problems.push(`the last look put ${String(found)} back after an undo of ${who}`);
      }
    });
  };

  /**
   * An undo that changes nothing, although letters of its step are on the page. Which letters a step has is counted here
   * from the depth of the history, and only for steps that wrote letters and did nothing else.
   *
   * With steps nothing says which letter one is. One or two that somebody took away and that come back into the line may
   * as well be typed anew, and an undo leaves them: a known limit (`docs/internals/collaboration.md`).
   */
  const watchUndo = (e: SatrainEditor, who: number): void => {
    const anew = new Set<string>();
    let done: (Set<string> | null)[] = [];
    let undone: (Set<string> | null)[] = [];
    e.tiptap.on("transaction", ({ transaction }) => {
      const { state } = e.tiptap;
      const kind = undoOf(transaction);
      if (kind === "undo") {
        const own = done.pop() ?? null;
        undone.push(own);
        const now = state.doc.textContent;
        const left = [...(own ?? [])].filter(
          (c) => now.includes(c) && !twiceByMerge.has(c) && !anew.has(c),
        );
        if (left.length > 0 && transaction.before.eq(state.doc))
          problems.push(`undo of ${who} changed nothing, and its ${left.join("")} is there`);
      } else if (kind === "redo") done.push(undone.pop() ?? null);
      else if (!isOthers(transaction) && transaction.docChanged) {
        if (undoDepth(state) > done.length) done.push(new Set());
        const own = done.at(-1);
        if (doing !== "write") done.splice(-1, 1, null);
        else if (own)
          for (const c of state.doc.textContent)
            if (c >= "\u4e00" && !transaction.before.textContent.includes(c)) own.add(c);
        undone = [];
      } else if (transaction.getMeta("y-sync$") === undefined)
        for (const c of fewIn(transaction))
          if (!transaction.before.textContent.includes(c)) anew.add(c);
      // (A step that others left nothing of leaves the history: which one it was is not known.)
      if (done.length !== undoDepth(state)) done = unknown(undoDepth(state));
      if (undone.length !== redoDepth(state)) undone = unknown(redoDepth(state));
    });
  };

  /** Whatever others do, the caret stays behind the letter it is behind, for as long as that letter is on the page. */
  const watchCaret = (e: SatrainEditor, who: number): void => {
    const { tiptap } = e;
    let last = tiptap.state.selection;
    // The line went with the caret in it: it only waits where it is, and goes back with the line.
    let adrift = false;
    tiptap.on("transaction", ({ transaction }) => {
      const { $head, empty } = last;
      last = tiptap.state.selection;
      // (A command of mine that changes and selects nothing is no other place: `sync/own-line.ts` waits on as well.)
      if (!isOthers(transaction)) adrift &&= !transaction.docChanged && !transaction.selectionSet;
      else if (!shown(transaction.doc).includes(String($head.parent.attrs["id"]).slice(-3)))
        adrift = true;
      if (adrift || !isOthers(transaction) || !empty || !$head.parent.isTextblock) return;
      const letter = $head.nodeBefore?.text?.at(-1) ?? "";
      if (!author.has(letter) || twiceByMerge.has(letter) || !text(e).includes(letter)) return;
      const now = behindCaret(e, 1);
      if (now !== letter)
        problems.push(`the caret of ${who} was behind ${letter} and is behind "${now}"`);
    });
  };

  /** One change of one person. Words of others that an undo or a redo takes away are a problem. */
  const act = (e: SatrainEditor, who: number): void => {
    const r = rand();
    const name =
      r < 0.35
        ? "write"
        : r < 0.6
          ? "undo"
          : r < 0.7
            ? "redo"
            : (CHANGES[Math.floor(rand() * CHANGES.length)] ?? "enter");
    log.push(`${who}:${name}`);
    doing = name;
    const before = lettersIn(e);
    const blocks = idsIn(e);
    const page = isShown ? shown(e.tiptap.state.doc) : "";
    undoing = name === "undo" || name === "redo";
    if (name === "write") write(e, who);
    else if (name === "undo") e.commands.undo();
    else if (name === "redo") e.commands.redo();
    else if (name === "toggle") makeToggle(e, rand);
    else OPS[name]?.(e, rand);
    undoing = false;
    const after = lettersIn(e);
    const gone = [...before].filter((c) => !after.has(c));
    for (const c of gone) away.add(c);
    for (const c of after) if (!before.has(c)) away.delete(c);
    if (name === "undo" || name === "redo") {
      const lost = gone.filter(
        (c) => author.get(c) !== who && !(name === "redo" && erased.get(c)?.has(who)),
      );
      if (lost.length > 0)
        problems.push(
          `${name} of ${who} took ${lost.join("")} away${page ? `\n  ${page}\n  ${shown(e.tiptap.state.doc)}` : ""}`,
        );
      const twice = doubled(text(e)).filter((c) => !twiceByMerge.has(c));
      if (twice.length > 0)
        problems.push(
          `${name} of ${who} doubled ${twice.join("")}${page ? `\n  ${page}\n  ${shown(e.tiptap.state.doc)}` : ""}`,
        );
    } else {
      const left = idsIn(e);
      if (DELETES.has(name)) for (const id of blocks) if (!left.has(id)) deleted.add(id);
      for (const c of gone) erased.set(c, (erased.get(c) ?? new Set()).add(who));
    }
  };

  /**
   * When everybody has the same page: a letter that nobody ever took away (`act` has judged every one that went in an
   * undo) is on it, and no letter is on it twice. This knows nothing of the numbers of letters, nor of the last look.
   */
  const atTheEnd = (e: SatrainEditor): readonly string[] => {
    const page = lettersIn(e);
    const all = [...author.keys(), ...[...atFirst.keys()].filter((c) => c >= "\u4e00")];
    const lost = all.filter((c) => !page.has(c) && !away.has(c) && !wentAlong.has(c));
    const twice = doubled(text(e));
    return [
      ...(lost.length > 0 ? [`${lost.join("")} is gone at the end and nobody took it away`] : []),
      ...(twice.length > 0 ? [`${twice.join("")} is there twice at the end`] : []),
    ];
  };
  /** What was done last, or with `SATRAIN_FUZZ_SHOW` everything, with the page after every change. */
  const told = (): string => log.slice(isShown ? 0 : -30).join(" ");
  return {
    told,
    act,
    problems,
    watch,
    watchCaret,
    watchNet,
    watchUndo,
    atTheEnd,
    looks: () => looks,
  };
}

/** What a change writes one or two letters at a time. */
const fewIn = ({ steps }: Pick<Transaction, "steps">): readonly string[] =>
  steps.flatMap((step) => {
    const { slice } = step as { slice?: Slice }; // as-ok: only some steps have one
    return slice && slice.size < 3 ? [...slice.content.textBetween(0, slice.content.size)] : [];
  });

const unknown = (length: number): null[] => Array.from({ length }, () => null);

const isOthers = (tr: { getMeta(key: string): unknown }): boolean =>
  tr.getMeta("satrain:remote") === true || tr.getMeta("y-sync$") !== undefined;
