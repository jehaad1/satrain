import type { Unsubscribe } from "../events/emitter.ts";
import { isRemote } from "../internal/transactions.ts";
import type { Kernel } from "../kernel/index.ts";
import type { PresenceAdapter } from "../sync/types.ts";
import { createPresenceOverlay, type PresenceOverlay } from "./overlay.ts";
import { stableSelection } from "./stable-range.ts";

/** Inputs of {@link attachPresence}. */
export interface PresenceWiring {
  readonly presence: PresenceAdapter;
  readonly kernel: Kernel;
  /** Notified after every applied transaction. */
  readonly subscribe: (listener: () => void) => Unsubscribe;
  readonly isFocused: () => boolean;
  /** Min gap between published selections (default 100 ms). */
  readonly throttleMs?: number;
  /** "Typing" turns off after this much quiet (default 1500 ms). */
  readonly typingMs?: number;
  /** After a change by somebody else the own place is told again only once it was quiet this long (default 500 ms). */
  readonly settleMs?: number;
  readonly clock?: () => number;
  readonly timers?: {
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  };
}

/** Between the focus of a press and the place it was pressed at, ms. */
const ARRIVING_MS = 150;

/**
 * Both directions of presence: draw the others' carets when the list changes, and publish the local selection / focused
 * block / typing flag (throttled, trailing edge so the final state always arrives). Returns the cleanup.
 */
export function attachPresence(w: PresenceWiring): () => void {
  const clock = w.clock ?? Date.now;
  const timers = w.timers ?? {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), // as-ok: opaque handle round-trip
  };
  const throttle = w.throttleMs ?? 100;
  let last = "";
  /** The others have my caret. */
  let shown = false;
  let lastSent = Number.NEGATIVE_INFINITY;
  let trailing: unknown = null;
  let typingTimer: unknown = null;
  let typing = false;

  // Drawn beside the document: twenty people who move do not cost this editor a single transaction.
  let overlay: PresenceOverlay | null = null;
  let drawnOn: unknown = null;
  const redraw = (): void => {
    if (w.kernel.isDestroyed || !w.kernel.isMounted) return;
    const { view } = w.kernel.tiptap;
    if (drawnOn !== view.dom) {
      overlay?.destroy();
      overlay = createPresenceOverlay(view);
      drawnOn = view.dom;
    }
    overlay?.setUsers(w.presence.users.getSnapshot());
  };
  const stopUsers = w.presence.users.subscribe(redraw);
  redraw();

  const publish = (): void => {
    trailing = null;
    if (w.kernel.isDestroyed) return;
    lastSent = clock();
    const selection = w.isFocused() ? stableSelection(w.kernel.state) : null;
    const key = JSON.stringify([selection, typing]);
    if (key === last) return;
    last = key;
    shown = selection !== null;
    w.presence.setLocal({
      selection,
      typing,
      focusedBlock: selection?.end.blockId ?? null,
    });
  };
  const schedule = (): void => {
    const wait = lastSent + throttle - clock();
    if (wait <= 0) publish();
    else if (trailing === null) trailing = timers.setTimeout(publish, wait);
  };
  // Somebody writing before my caret moves it without me doing anything. The others move it along by themselves, and
  // a number sent now would meet a document that has gone on: wait until it is quiet.
  let settling: unknown = null;
  let seen = w.kernel.state;
  // Transactions are looked at below; this is for the rest (focus).
  let arriving: unknown = null;
  const focusMoved = (): void => {
    timers.clearTimeout(arriving);
    // A press brings the focus first and its place a moment later. Sent at once, my caret would flash at the top.
    if (w.isFocused() && !shown) arriving = timers.setTimeout(publish, ARRIVING_MS);
    else schedule();
  };
  const stopEditor = w.subscribe(() => {
    if (w.kernel.state === seen) focusMoved();
  });
  // What other people write changes this document too: only an edit made here is typing.
  const stopTyping = w.kernel.onTransaction(({ transaction, appended }) => {
    if (w.kernel.isMounted && drawnOn !== w.kernel.tiptap.view.dom) redraw();
    overlay?.follow(transaction, ...appended);
    seen = w.kernel.state;
    timers.clearTimeout(settling);
    if (isRemote(transaction)) {
      settling = timers.setTimeout(schedule, w.settleMs ?? 500);
      return;
    }
    if (!transaction.docChanged && !transaction.selectionSet) return focusMoved();
    if (transaction.docChanged) {
      typing = true;
      timers.clearTimeout(typingTimer);
      typingTimer = timers.setTimeout(() => {
        typing = false;
        publish();
      }, w.typingMs ?? 1500);
    }
    schedule();
  });
  schedule();

  return () => {
    stopUsers();
    stopEditor();
    stopTyping();
    overlay?.destroy();
    timers.clearTimeout(trailing);
    timers.clearTimeout(settling);
    timers.clearTimeout(arriving);
    timers.clearTimeout(typingTimer);
    w.presence.setLocal({ selection: null, typing: false, focusedBlock: null });
  };
}
