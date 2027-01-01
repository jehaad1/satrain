import { ID_FIX, isRemote, MERGED } from "../internal/transactions.ts";
import { type EditorState, Plugin, type TiptapEditor, type Transaction } from "../kernel/index.ts";
import { joinFillers } from "./fillers.ts";
import { isBlank } from "./own-line.ts";
import { applyShared } from "./shared-doc.ts";

/** Time for a repair to reach the others, ms: each place in the row waits this much longer than the one before. */
const TURN_MS = 700;
const FIRST_MS = 80;

/**
 * Repairs after a merge. Changes of several people that are each fine can meet in something that is not: two blocks
 * with one id, table rows of different lengths, a callout with nothing in it. The plugins that watch over such rules
 * would repair it at once, on every screen, inside the change that came from outside. With Yjs that repair never
 * reached the shared document, so people saw different things; with OT everybody sent their own.
 *
 * So one rule for all of them: nothing that changes the document is added to a change from outside. It is owed, and a
 * moment later one editor makes it as an ordinary change of its own. Editors wait in a row; whoever comes later finds
 * it done.
 */
export interface Repairs {
  /** Do this when it is this editor's turn, if it is still needed then. */
  owe(work: () => void): void;
  /** Do now what is owed (a command is about to change the same place). */
  settle(): void;
}

/** Options of {@link createRepairs}. */
export interface RepairOptions {
  /** This editor's place among the people here (0 = first), the same count on every client. Default: random. */
  readonly turn?: () => number;
  /**
   * Give a block whose id is taken its new id at once, inside the change from outside. Right for a sync that sends
   * every step of the editor (OT): the last one wins on every screen. Yjs never sees such a step.
   */
  readonly idsAtOnce?: boolean;
  /** Called first, before the rules of the page are looked at: what only the shared document can put right. */
  readonly before?: () => void;
  /** Told about a repair that threw when nobody was waiting for it. The rest of what was owed is done all the same. */
  readonly onError?: ((error: unknown) => void) | undefined;
}

/** What {@link createRepairs} gives to the extension that installs it. */
export interface RepairParts extends Repairs {
  readonly plugin: Plugin;
  /** After every transaction of the editor. */
  after(editor: TiptapEditor): void;
  destroy(): void;
}

/**
 * Collects the repairs of one editor.
 * @example
 * ```ts
 * const repairs = createRepairs({ turn: () => 0 });
 * ```
 * @since 0.1.0
 */
export function createRepairs(options: RepairOptions = {}): RepairParts {
  const turn = options.turn ?? (() => Math.random() * 3);
  /** The change from outside that is being applied, and the state it met. */
  let outside: { readonly tr: Transaction; readonly state: EditorState; landed: boolean } | null =
    null;
  /** The state before the first change something is owed for. */
  let owedSince: EditorState | null = null;
  const work = new Set<() => void>();
  let editor: TiptapEditor | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const settle = (): void => {
    clearTimeout(timer);
    timer = undefined;
    if (!editor || editor.isDestroyed || !editor.isEditable) return; // still owed: it may be written on later
    const before = owedSince;
    owedSince = null;
    const at = editor;
    const jobs = [...work];
    work.clear();
    // The page of the others is not here yet. A repair would write this empty line into it, and whoever brings the
    // first content would find that there is some.
    if (isBlank(editor.state.doc)) return;
    // One that fails does not take the others with it; the page hears of it at the end.
    const errors: unknown[] = [];
    const todo = [() => joinFillers(at), () => options.before?.(), ...jobs];
    if (before) todo.push(...at.state.plugins.map((one) => () => replay(at, before, one)));
    for (const job of todo)
      try {
        job();
      } catch (cause) {
        errors.push(cause);
      }
    if (errors.length > 0) throw errors[0];
  };

  /** Wait for this editor's turn, if something is owed. */
  const wait = (): void => {
    if ((!owedSince && work.size === 0) || timer !== undefined || !editor?.isEditable) return;
    // Who is here is asked only then: after a break the document arrives before the people do, and everybody would
    // think to be the first.
    const late = (work: () => void, ms: number): void => {
      timer = setTimeout(() => {
        timer = undefined;
        try {
          work();
        } catch (cause) {
          if (!options.onError) throw cause;
          options.onError(cause);
        }
      }, ms);
    };
    late(() => late(settle, turn() * TURN_MS), FIRST_MS);
  };

  const plugin = new Plugin({
    state: {
      init: () => null,
      apply(tr) {
        if (outside?.tr !== tr) return null;
        outside.landed = true;
        // The rules of the page say nothing on a page that is only read. They are asked when it may be written on.
        if (tr.docChanged && editor && !editor.isEditable) owedSince ??= outside.state;
        return null;
      },
    },
    filterTransaction(tr, state) {
      if (outside && (!outside.landed || isRemote(tr))) outside = null;
      if (!outside) {
        if (isRemote(tr)) outside = { tr, state, landed: false };
        return true;
      }
      if (!tr.docChanged || (options.idsAtOnce && tr.getMeta(ID_FIX) === true)) return true;
      owedSince ??= outside.state;
      return false;
    },
    view: () => ({
      update() {
        outside = null;
        wait(); // also when a page that was read-only may be written on again
      },
    }),
  });

  return {
    plugin,
    owe(job) {
      work.add(job);
    },
    settle: () => {
      if (owedSince || work.size > 0) settle();
    },
    after(e) {
      outside = null;
      editor = e;
      wait();
    },
    destroy: () => clearTimeout(timer),
  };
}

/** Ask a plugin what it has to add to everything that happened since `before`, and make it a local change. */
function replay(editor: TiptapEditor, before: EditorState, plugin: Plugin): void {
  const { state } = editor;
  const { appendTransaction } = plugin.spec;
  if (!appendTransaction) return;
  const since = applyShared(before.tr, state.doc.content.content);
  if (!since.docChanged) return;
  const tr = appendTransaction.call(plugin, [since.setMeta(MERGED, true)], before, state);
  if (tr?.docChanged) editor.view.dispatch(tr.setMeta("addToHistory", false));
}
