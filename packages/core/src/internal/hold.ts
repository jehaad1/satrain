import {
  type EditorView,
  Plugin,
  PluginKey,
  type Selection,
  TextSelection,
  type Transaction,
} from "../kernel/index.ts";
import { later } from "./later.ts";
import { isRemote, MERGED } from "./transactions.ts";

/** Longer than this nobody waits, ms: what was typed goes where the caret is. */
const PATIENCE = 3000;

/** Where something is after each transaction it is given. */
export type Place = (tr?: Transaction) => Selection;
/**
 * A caret stays before what is written at it meanwhile (`side` 1: behind it), a selection goes along with its content.
 * Once somebody has written over the selected words it is a caret: the new words are not its own.
 */
export function placeOf(selection: Selection, side: () => -1 | 1 = () => -1): Place {
  let { from, to } = selection;
  let range = selection.empty ? null : selection.getBookmark();
  let { doc } = selection.$from;
  return (tr) => {
    if (tr) {
      const { mapping } = tr;
      const over = mapping.mapResult(from).deletedAfter && mapping.mapResult(to).deletedBefore;
      from = mapping.map(from, side());
      to = mapping.map(to);
      range = (!over && range?.map(mapping)) || null;
      doc = tr.doc;
    }
    return range?.resolve(doc) ?? TextSelection.near(doc.resolve(from));
  };
}

/** A key, or something to do. `left`: the person has gone elsewhere since; `field`: the field of a block is open. */
export type Press = KeyboardEvent | ((left: boolean, field: boolean) => void);
/** Presses that came one after the other, and where that was if the caret has left since. */
export interface Run {
  readonly presses: { readonly what: Press; readonly code: Promise<unknown> | undefined }[];
  /** Where the caret was when the person left; the player goes back there. */
  place: Place | null;
  left: boolean;
}

/** What an editor keeps while code is on its way. */
export interface Held {
  runs: Run[];
  /** Somebody waits for the code, or presses again. */
  busy: boolean;
  /** The presses that are played now, and may wait for more code in between. */
  active: Run | null;
  /** Pressed again in this moment: what changes in the text is ours. */
  pressing: boolean;
  /** Where the person has gone since; the caret goes back there. */
  since: Place | null;
}
/** Presses again what was kept; it comes with the rules of the late keys. */
export interface Player {
  readonly play: (view: EditorView, held: Held) => Promise<void>;
}

/** Keys that wait for code, and everything that is pressed behind them. */
export interface Hold {
  /** Press this key when the code is here, or was not to be had. */
  readonly key: (view: EditorView, key: KeyboardEventInit, code: Promise<unknown>) => void;
  /**
   * Do this with the code, where the caret is now, before all that is pressed from here on. `left`: the person has gone
   * elsewhere since, and pressed nothing behind it; `field`: the field of a block (a formula) has the focus.
   */
  readonly after: <M>(
    view: EditorView,
    code: Promise<M>,
    use: (code: M, left: boolean, field: boolean) => void,
  ) => void;
  /** Is anything waiting? */
  readonly busy: () => boolean;
  /** The code for a key did not come: the engine's own rules are asked. */
  readonly gaveUp: () => boolean;
}

/** `true` when the code is here, `false` when it is not to be had, or not in time. */
const inTime = (code: Promise<unknown>): Promise<boolean> =>
  new Promise((tell) => {
    const stop = setTimeout(tell, PATIENCE, false);
    const say = (here: boolean) => (): void => {
      clearTimeout(stop);
      tell(here);
    };
    code.then(say(true), say(false));
  });

/** A key behind a waiting one waits too. What only the browser can do (copy, reload, its own menus) does not. */
const waits = (e: KeyboardEvent): boolean =>
  !e.isComposing &&
  (e.ctrlKey || e.metaKey
    ? /^(?:[abdiuyz]|Enter|Backspace|Delete|Arrow.*)$/i.test(e.key)
    : e.key.length === 1 || /^(?:Enter|Tab|Escape|Backspace|Delete|Arrow.*)$/.test(e.key));

/** Without the player (offline): the letters and the editor's own keys, where the caret is. */
function plain(view: EditorView, what: Press): void {
  if (typeof what === "function") what(false, false);
  else if (view.someProp("handleKeyDown", (f) => f(view, what)) || what.ctrlKey || what.metaKey)
    return;
  else if (what.key.length === 1) view.dispatch(view.state.tr.insertText(what.key));
  else if (what.key === "Backspace") view.dom.ownerDocument.execCommand("delete");
}

const KEY = /* @__PURE__ */ new PluginKey("satrainHold");

/** The hold of the editor this view belongs to. */
export const holdOf = (view: EditorView): Hold | undefined =>
  (KEY.get(view.state)?.spec as { hold?: Hold } | undefined)?.hold; // as-ok: our own plugin's spec

/** Do something with code that is fetched for it, in its place among what is pressed ({@link Hold.after}). */
export function inOrder<M>(view: EditorView, code: Promise<M>, use: (code: M) => void): void {
  const hold = holdOf(view);
  if (hold) hold.after(view, code, use);
  else later(code, use);
}

/**
 * Keeps the order of what is pressed while code is on its way: letters, keys and pastes behind the first one wait with
 * it, and a press of the pointer elsewhere leaves them the place they were meant for (EC-BHV-34).
 */
export function holdPlugin(load: () => Promise<Player>): Plugin {
  const held: Held = { runs: [], busy: false, active: null, pressing: false, since: null };
  let gaveUp = false;

  const play = async (view: EditorView): Promise<void> => {
    if (held.busy) return;
    held.busy = true;
    try {
      await held.runs[0]?.presses[0]?.code;
      let player: Player | undefined;
      await inTime(
        load().then((m) => {
          player = m;
        }),
      );
      if (player) await player.play(view, held);
      else if (!view.isDestroyed)
        for (const { presses } of held.runs) for (const { what } of presses) plain(view, what);
    } finally {
      // Whatever went wrong in one press, the keyboard is never left waiting.
      held.runs = [];
      held.since = held.active = null;
      held.busy = held.pressing = false;
    }
  };
  const add = (what: Press, code?: Promise<unknown>): void => {
    const last = held.runs.at(-1);
    const next = { what, code };
    // A key that is pressed again asks for more code: that comes before all that was pressed after it.
    if (held.active && held.pressing) held.active.presses.unshift(next);
    else if (last && !last.left) last.presses.push(next);
    else held.runs.push({ presses: [next], place: null, left: false });
  };

  const hold: Hold = {
    busy: () => held.runs.length > 0,
    gaveUp: () => gaveUp,
    key(view, key, code) {
      const press = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...key });
      add(
        press,
        inTime(code).then((here) => {
          gaveUp = !here;
        }),
      );
      void play(view);
    },
    after(view, code, use) {
      let act: Exclude<Press, KeyboardEvent> = (...at) => later(code, (m) => use(m, ...at)); // still not here: when it comes
      const here = inTime(
        code.then((m) => {
          act = (...at) => use(m, ...at);
        }),
      );
      add((...at) => act(...at), here);
      void play(view);
    },
  };
  return new Plugin({
    key: KEY,
    hold,
    appendTransaction(all, before) {
      // (What happened a while ago is shown to the rules of the page once more: it has moved every place already.)
      const trs = all.filter((tr) => !tr.getMeta(MERGED));
      const run = held.active ?? held.runs.at(-1);
      // The person went elsewhere, or wrote with a keyboard whose letters cannot wait.
      const left = (tr: Transaction): boolean =>
        !isRemote(tr) &&
        (tr.selectionSet || (tr.docChanged && tr.getMeta("addToHistory") !== false));
      if (run && !held.pressing && (held.active || !run.left) && trs.some(left)) {
        run.place = placeOf(before.selection);
        run.left = true;
      }
      for (const tr of trs) {
        for (const { place } of held.runs) place?.(tr);
        held.since?.(tr);
      }
      return null;
    },
    props: {
      handleDOMEvents: {
        keydown(_view, event) {
          if (held.runs.length === 0 || !event.isTrusted || event.defaultPrevented) return false;
          if (!waits(event)) return false;
          event.preventDefault();
          event.stopPropagation(); // whoever listens around the editor gets it when its turn comes
          add(event);
          return true;
        },
      },
    },
  });
}
