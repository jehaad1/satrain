import { autoscrollStep, rectOf } from "@satrain/react";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type Lift, lift } from "../drag/lift.ts";
import { scrollSideways } from "../edge-scroll.ts";
import { followPress, type PressPoint, swallowClick } from "../press-drag.ts";

/** Where a card would land. */
export interface BoardDrop {
  readonly column: string | null;
  readonly index: number;
}

/** Options of {@link useCardDrag}. */
export interface CardDragOptions {
  /** The scrolling board element (hit testing and autoscroll). */
  readonly board: HTMLElement | null;
  /** The card is shown in its new place from this call on. */
  readonly onDrop: (rowId: string, from: string | null, to: BoardDrop) => void;
  readonly overlayHost: () => HTMLElement | null;
  readonly enabled: boolean;
  /** Cards move up and down only: nobody can set what their column stands for. */
  readonly stays: boolean;
}

/** The card that is being dragged, how much room it needs, and where it would land. */
export interface CardDragging {
  readonly rowId: string;
  readonly from: string | null;
  readonly height: number;
  readonly drop: BoardDrop | null;
}

/**
 * Pointer-driven card dragging: from anywhere on the card; a finger rests on it first, also on its button.
 * Hit testing reads geometry only through `rectOf`: the column under the pointer comes from
 * `elementsFromPoint`, the index from the cards' midpoints. A drop where nothing changes is ignored by the caller.
 */
export function useCardDrag({ board, onDrop, enabled, stays, overlayHost }: CardDragOptions): {
  readonly dragging: CardDragging | null;
  readonly start: (rowId: string, from: string | null, e: React.PointerEvent<HTMLElement>) => void;
  /** True for the click that ends a drag (so the card is not opened by it). */
  readonly wasDragged: () => boolean;
} {
  const [dragging, setDragging] = useState<CardDragging | null>(null);
  const active = useRef(false);
  const start = useCallback(
    (rowId: string, from: string | null, e: React.PointerEvent<HTMLElement>) => {
      const win = board?.ownerDocument.defaultView;
      if (!enabled || !board || !win || e.button !== 0) return;
      if ((e.target as HTMLElement).closest("a,input,textarea,select,[role=checkbox]")) return;
      // Over no column (between two, or below them) the card keeps the last place it was offered.
      let drop: BoardDrop | null = null;
      let copy: Lift | null = null;
      const card = (e.target as HTMLElement).closest<HTMLElement>("[data-row]"); // as-ok: DOM event target
      const height = card ? rectOf(card).height : 0;
      const press = { x: e.clientX, y: e.clientY };
      const resolve = (pos: PressPoint): void => {
        const doc = board.ownerDocument;
        const hit = doc
          .elementsFromPoint(pos.x, pos.y)
          .find((el) => el instanceof win.HTMLElement && el.hasAttribute("data-column")) as
          | HTMLElement
          | undefined; // as-ok: filtered by instanceof
        const over = hit?.dataset["column"];
        if (hit && (!stays || over === (from ?? "\u0000"))) {
          const cards = [...hit.querySelectorAll<HTMLElement>("[data-row]")].filter(
            (c) => c.dataset["row"] !== rowId,
          );
          let index = cards.length;
          for (let i = 0; i < cards.length; i++) {
            const r = rectOf(cards[i] as HTMLElement); // as-ok: index in range
            if (pos.y < r.top + r.height / 2) {
              index = i;
              break;
            }
          }
          const key = hit.dataset["column"] ?? "";
          drop = { column: key === "\u0000" ? null : key, index };
        }
        const next = drop;
        setDragging((d) =>
          d && d.drop?.column === next?.column && d.drop?.index === next?.index
            ? d
            : { rowId, from, height, drop: next },
        );
      };
      let pressed: number | undefined = e.clientY;
      followPress(win, e, {
        onStart: () => {
          active.current = true;
          if (card) copy = lift(card, overlayHost(), press);
        },
        onFrame: (at, elapsed) => {
          copy?.move(at);
          if (!autoscrollStep(board, win, at.y, elapsed, win.innerHeight, pressed))
            pressed = undefined;
          scrollSideways(board, at.x, elapsed);
          resolve(at);
        },
        onEnd: ({ moved, apply }) => {
          if (!moved) return;
          swallowClick(win, active); // the click that ends a drag must not open the card
          // Drawn at once, however slow the store is: the copy flies to where the card is now.
          flushSync(() => {
            if (apply && drop) onDrop(rowId, from, drop);
            setDragging(null);
          });
          copy?.settle(() => board.querySelector(`[data-row="${CSS.escape(rowId)}"]`));
        },
      });
    },
    [board, enabled, stays, onDrop, overlayHost],
  );
  return { dragging, start, wasDragged: () => active.current };
}
