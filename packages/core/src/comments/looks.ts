import { createStore, type Store } from "../sync/types.ts";
import type { Thread, ThreadId } from "./types.ts";

/** How the words of the threads look in this editor. */
export interface CommentLooks {
  /** Take care of the element around commented words; returns how to stop. */
  add(threadId: ThreadId, el: HTMLElement): () => void;
  /** Follow the threads of a store: the words of a resolved or deleted one look like any others. */
  follow(threads: Store<readonly Thread[]>): () => void;
  /** The threads somebody is reading right now. */
  readonly active: Store<readonly ThreadId[]>;
  activate(ids: readonly ThreadId[]): void;
}

/**
 * The marks in the document only carry a thread id. If its words stand out is known to the store, and which thread is
 * open to the UI, so the elements are told directly: neither is a change of the document.
 */
export function createCommentLooks(): CommentLooks {
  const elements = new Map<HTMLElement, ThreadId>();
  let open: ReadonlySet<ThreadId> | null = null;
  const active = createStore<readonly ThreadId[]>([]);
  const paint = (el: HTMLElement, id: ThreadId): void => {
    el.toggleAttribute("data-resolved", open !== null && !open.has(id));
    el.toggleAttribute("data-active", active.getSnapshot().includes(id));
  };
  const all = (): void => {
    for (const [el, id] of elements) paint(el, id);
  };
  return {
    active,
    add(id, el) {
      elements.set(el, id);
      paint(el, id);
      return () => void elements.delete(el);
    },
    follow(threads) {
      const read = (): void => {
        open = new Set(
          threads
            .getSnapshot()
            .filter((t) => !t.resolved)
            .map((t) => t.id),
        );
        all();
      };
      read();
      return threads.subscribe(read);
    },
    activate(ids) {
      if (ids.length === 0 && active.getSnapshot().length === 0) return;
      active.set(ids);
      all();
    },
  };
}
