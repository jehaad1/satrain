import type { VirtualElement } from "@floating-ui/dom";
import { scrollerOf } from "./use-anchored.ts";

/** Space (px) between the bar and the edge of the picture it lies on. */
const INSET = 8;
/** Space (px) beside a small picture: the bar to resize it stands on its edge. */
const BESIDE = 16;
/** How wide (px) the bar to resize a picture is at its side, and how tall there (a short one is drawn on a low picture). */
const HANDLE = { wide: 20, tall: 64, short: 28, low: 80 };
/** A picture has to be this many times as tall as the bar, or too little of it would be left to see. */
const TALL = 3;

/** What {@link mediaBarAnchor} needs to know. */
export interface MediaBarPlace {
  readonly figure: HTMLElement;
  /** The bar itself, for its size. */
  readonly bar: () => HTMLElement | null;
  readonly rtl: boolean;
  /** A file or a sound: the bar stands in its row, which makes room for it. */
  readonly inRow: boolean;
}

/**
 * Where the tools of a selected picture stand (EC-MED-47): on the picture, at the end of its upper edge, and at the
 * edge of the window while a tall one scrolls by; beside a picture that is too small for them; in the row of a file or
 * a sound. Never over words. The box returned is the bar's own, so whatever places it has nothing left to decide.
 */
export function mediaBarAnchor({ figure, bar, rtl, inRow }: MediaBarPlace): VirtualElement {
  const frame = figure.querySelector(".satrain-media__frame") ?? figure;
  return {
    contextElement: figure,
    getBoundingClientRect() {
      const box = bar();
      const at = frame.getBoundingClientRect();
      const w = box?.offsetWidth ?? 0;
      const h = box?.offsetHeight ?? 0;
      const [x, y] = inRow
        ? [rtl ? at.left + INSET : at.right - INSET - w, (at.top + at.bottom - h) / 2]
        : onPicture(figure, at, { w, h }, rtl);
      return new DOMRect(x, y, w, 0);
    },
  };
}

function onPicture(
  figure: HTMLElement,
  at: DOMRect,
  { w, h }: { readonly w: number; readonly h: number },
  rtl: boolean,
): readonly [number, number] {
  const win = figure.ownerDocument.defaultView;
  const wide = win?.innerWidth ?? 0;
  const fits = at.width >= w + 2 * (INSET + HANDLE.wide);
  if (fits && at.height >= h * TALL) {
    const y = onEdge(figure, at, h, INSET);
    return [atEnd(at, w, rtl, besideHandle(at, y, h)), y];
  }
  const middle = at.height < h ? (at.top + at.bottom - h) / 2 : onEdge(figure, at, h, 0);
  const right = at.right + BESIDE;
  const left = at.left - BESIDE - w;
  const roomRight = right + w <= wide - INSET;
  const roomLeft = left >= INSET;
  if (rtl ? roomLeft : roomRight) return [rtl ? left : right, middle];
  // The other side has the handle of the block: only when this one has no room.
  if (rtl ? roomRight : roomLeft) return [rtl ? right : left, middle];
  // Nowhere else to go: on the picture, over the empty space around it when it is smaller than the bar.
  const y = (at.top + at.bottom - h) / 2;
  const x = fits ? atEnd(at, w, rtl, besideHandle(at, y, h)) : rtl ? at.right - w : at.left;
  return [Math.max(INSET, Math.min(x, wide - INSET - w)), y];
}

const atEnd = (at: DOMRect, w: number, rtl: boolean, room: number): number =>
  rtl ? at.left + INSET + room : at.right - INSET - w - room;

/**
 * The room (px) the bar leaves at its side for the handle that resizes the picture: none while it stands above it, all
 * of the handle's width when the two are level, and little by little in between, as a tall picture scrolls by.
 */
function besideHandle(at: DOMRect, y: number, h: number): number {
  const handle = at.height < HANDLE.low ? HANDLE.short : HANDLE.tall;
  const apart = Math.abs(y + h / 2 - (at.top + at.bottom) / 2) - (h + handle) / 2;
  return Math.min(Math.max(HANDLE.wide - apart, 0), HANDLE.wide);
}

/** At the upper edge of the picture, or of what is seen of it; it leaves with the picture's foot. */
function onEdge(figure: HTMLElement, at: DOMRect, h: number, inset: number): number {
  const page = figure.ownerDocument.documentElement;
  const pad = figure.ownerDocument.defaultView?.getComputedStyle(page).scrollPaddingTop;
  const scroller = scrollerOf(figure);
  const top = Math.max(
    Number.parseFloat(pad ?? "") || 0,
    scroller ? scroller.getBoundingClientRect().top : 0,
  );
  const y = Math.min(Math.max(at.top + inset, top + INSET), at.bottom - inset - h);
  // Too little of it is left to stand on: out of the window, where it is not drawn.
  return y < top ? -1000 : y;
}

/** Tell `root` how wide the bar in a row is (`--satrain-media-bar`): the row keeps its words clear of it. */
export function makeRoomFor(root: HTMLElement, bar: HTMLElement): () => void {
  const tell = (): void =>
    root.style.setProperty("--satrain-media-bar", `${bar.offsetWidth + INSET}px`);
  tell();
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(tell);
  sizes?.observe(bar);
  return () => {
    sizes?.disconnect();
    root.style.removeProperty("--satrain-media-bar");
  };
}
