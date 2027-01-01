import type { SatrainEditor } from "@satrain/core";

/**
 * Blocks flow to their new places. A change of structure (a move, a split, a new or removed block, an indent, a toggle
 * that opens) is instant in the document; on screen every block that is still there slides from where it was seen to
 * where it is, and a new one fades in. Only `translate` and `opacity` move, so nothing is laid out again, and a second
 * change in the middle starts from where the blocks are at that moment.
 */
export interface Flow {
  /** The next change starts these blocks from here (where a dragged copy was let go). */
  launch(ids: readonly string[], at: Launch): void;
  /** Blocks are on their way: they are not where they will be. */
  running(): boolean;
  /** Called each time all of them have arrived. Returns the way to stop listening. */
  onSettled(listener: () => void): () => void;
  destroy(): void;
}

/** Where the dragged copy was let go, in the window. */
export interface Launch {
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

/** The flow of each editor: known from the first frame, while the flow itself comes with the handle (`flow.ts`). */
// module-state-ok: WeakMap keyed by editor, so a drag finds the flow of its own editor; nothing outlives the editor
export const flows: WeakMap<SatrainEditor, Flow> = new WeakMap();

/** The flow of an editor, when it has one. */
export const flowOf = (editor: SatrainEditor): Flow | undefined => flows.get(editor);

/**
 * The duration the theme gives to a change of place, in ms; 0 with reduced motion. Read a duration only through this:
 * a build that makes the CSS smaller turns `240ms` into `.24s`.
 */
export function durationOf(el: Element, token = "slow"): number {
  const value = el.ownerDocument.defaultView
    ?.getComputedStyle(el)
    .getPropertyValue(`--satrain-duration-${token}`)
    .trim();
  const n = Number.parseFloat(value ?? "");
  if (!Number.isFinite(n)) return 0;
  const ms = value?.endsWith("ms") ? n : n * 1000;
  return ms < 1 ? 0 : ms;
}
