import { COLUMN_COUNT, type SatrainEditor } from "@satrain/core";
import { withAllMessages } from "../i18n/all-messages.ts";
import { rootOf } from "./dom-root.ts";
import { fixedShift } from "./fixed-shift.ts";
import { durationOf } from "./flow-of.ts";
import { rectOf } from "./rect.ts";

// module-state-ok: immutable interaction constants
/** The pointer has come to the line, and is not only passing it. */
const SHOW_MS = 90;
/** No column gets narrower than this (px), or than a third of its share where there is less room. */
const LEAST = 80;
/** This close (px) to a round share the line is held there. */
const SNAP = 7;
/** The shares of two neighbors the line is held at. */
const ROUND = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4] as const;

/** Two neighbors, by the elements they are drawn with. */
interface Pair {
  readonly row: HTMLElement;
  /** Index of the column before the line. */
  readonly index: number;
  readonly rtl: boolean;
}

const columnsOf = (row: Element): HTMLElement[] => [...row.children] as HTMLElement[]; // as-ok: drawn by the schema

/** The two columns whose gap the pointer is in: there it is on the row itself and on no column. */
function pairAt(prose: HTMLElement, target: EventTarget | null, x: number): Pair | null {
  if (!(target instanceof HTMLElement) || !target.matches(".satrain-columns")) return null;
  if (target.closest(".ProseMirror") !== prose) return null;
  const style = getComputedStyle(target);
  const rtl = style.direction === "rtl";
  const boxes = columnsOf(target).map(rectOf);
  const index = boxes.findIndex((box, i) => {
    const next = boxes[i + 1];
    if (!next || next.top >= box.bottom) return false; // one under the other in a narrow editor
    return rtl ? x <= box.left && x >= next.right : x >= box.right && x <= next.left;
  });
  return index < 0 ? null : { row: target, index, rtl };
}

/** The widths of a row while they are being changed: drawn, and nowhere written (the document changes once, at the end). */
function previewOf(columns: readonly HTMLElement[]) {
  const runs = new Map<HTMLElement, Animation>();
  return {
    set(widths: readonly number[]): void {
      columns.forEach((el, i) => {
        const frame = [{ flexGrow: widths[i] ?? 1 }, { flexGrow: widths[i] ?? 1 }];
        const run = runs.get(el);
        if (run?.effect instanceof KeyframeEffect) run.effect.setKeyframes(frame);
        else runs.set(el, el.animate(frame, { duration: 1, fill: "both" }));
      });
    },
    clear(): void {
      for (const run of runs.values()) run.cancel();
      runs.clear();
    },
  };
}

/** From the widths that were seen to those of the document. */
function glide(row: HTMLElement, from: readonly number[]): void {
  const duration = durationOf(row, "slow");
  if (!duration) return;
  columnsOf(row).forEach((el, i) => {
    const to = Number.parseFloat(getComputedStyle(el).flexGrow) || 1;
    const was = from[i] ?? to;
    if (Math.abs(to - was) > 0.004)
      el.animate([{ flexGrow: was }, { flexGrow: to }], {
        duration,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      });
  });
}

/** The place of the line between two columns, held at round shares and never closer to an edge than a column needs. */
export function splitAt(first: number, pair: number, free = false): number {
  const least = Math.min(LEAST, pair / 3);
  const held = free ? undefined : ROUND.find((r) => Math.abs(pair * r - first) <= SNAP);
  return Math.min(pair - least, Math.max(least, held === undefined ? first : pair * held));
}

/**
 * The line between two columns (EC-CON-17 to 19): it comes when the pointer rests in the gap, goes with it from side to
 * side and is held at a quarter, a third and the middle (not with Alt). A double press makes the row even, the small plus
 * on it adds a column there, `Esc` puts everything back. The widths are drawn while they change and written once.
 */
export function attachColumnResize(
  editor: SatrainEditor,
  root: HTMLElement,
  hostOf: () => HTMLElement,
): () => void {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  const words = withAllMessages(editor.t);
  let line: HTMLElement | null = null;
  let shown: Pair | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: ((commit: boolean) => void) | null = null;

  const posOf = (row: HTMLElement): number | null => {
    if (!row.isConnected) return null;
    const pos = editor.tiptap.view.posAtDOM(row, 0) - 1;
    return editor.tiptap.state.doc.nodeAt(pos)?.type.name === "columns" ? pos : null;
  };
  const hide = (): void => {
    clearTimeout(timer);
    if (stop) return;
    shown = null;
    line?.remove();
    line = null;
  };
  /** Put the line in the middle of its gap, as high as the row. */
  const place = (): void => {
    if (!shown || !line) return;
    const columns = columnsOf(shown.row);
    const [a, b] = [columns[shown.index], columns[shown.index + 1]];
    if (!a || !b) return;
    const [first, second, row] = [rectOf(a), rectOf(b), rectOf(shown.row)];
    const [from, to] = shown.rtl ? [second.right, first.left] : [first.right, second.left];
    const shift = fixedShift(line.parentElement ?? hostOf());
    line.style.translate = `${from + shift.x}px ${row.top + shift.y}px`;
    line.style.inlineSize = `${to - from}px`;
    line.style.blockSize = `${row.height}px`;
  };

  const drag = (e: PointerEvent): void => {
    if (e.button !== 0 || !shown || !line || stop) return;
    e.preventDefault();
    e.stopPropagation();
    const { row, index, rtl } = shown;
    const columns = columnsOf(row);
    const px = columns.map((c) => rectOf(c).width);
    const [first, second] = [px[index] ?? 0, px[index + 1] ?? 0];
    const sum = px.reduce((n, w) => n + w, 0);
    if (!first || !second || !sum) return;
    const own = line;
    const shares = own.querySelectorAll<HTMLElement>(".satrain-column-line__share");
    const preview = previewOf(columns);
    const whole = new Intl.NumberFormat(editor.locale, { maximumFractionDigits: 0 });
    let now = px;
    const draw = (x: number, y: number, free: boolean): void => {
      const way = (x - e.clientX) * (rtl ? -1 : 1);
      const at = splitAt(first + way, first + second, free);
      now = px.map((w, i) => (i === index ? at : i === index + 1 ? first + second - at : w));
      preview.set(now.map((w) => (w / sum) * px.length));
      place();
      own.style.setProperty("--_y", `${y - rectOf(row).top}px`);
      shares.forEach((el, i) => {
        el.textContent = whole.format((100 * (now[index + i] ?? 0)) / sum);
      });
    };
    let frame = 0;
    let last = e;
    const move = (m: PointerEvent): void => {
      if (m.pointerId !== e.pointerId) return;
      last = m;
      own.dataset["dragging"] = "";
      frame ||= win.requestAnimationFrame(() => {
        frame = 0;
        draw(last.clientX, last.clientY, last.altKey);
      });
    };
    const up = (u: PointerEvent): void => {
      if (u.pointerId === e.pointerId) stop?.(true);
    };
    const cancel = (): void => stop?.(false);
    const key = (k: KeyboardEvent): void => {
      if (k.key !== "Escape") return;
      k.preventDefault();
      k.stopPropagation();
      cancel();
    };
    const gone = editor.on("destroy", cancel);
    doc.documentElement.classList.add("satrain-resizing");
    win.addEventListener("pointermove", move, true);
    win.addEventListener("pointerup", up, true);
    win.addEventListener("pointercancel", cancel, true);
    win.addEventListener("blur", cancel);
    win.addEventListener("keydown", key, true);
    stop = (commit) => {
      stop = null;
      gone();
      win.cancelAnimationFrame(frame);
      doc.documentElement.classList.remove("satrain-resizing");
      win.removeEventListener("pointermove", move, true);
      win.removeEventListener("pointerup", up, true);
      win.removeEventListener("pointercancel", cancel, true);
      win.removeEventListener("blur", cancel);
      win.removeEventListener("keydown", key, true);
      delete own.dataset["dragging"];
      if (commit && last !== e) draw(last.clientX, last.clientY, last.altKey);
      // Somebody else may have changed the row meanwhile: then its new shape stands.
      const pos = commit && now !== px && columnsOf(row).length === px.length ? posOf(row) : null;
      const seen = now.map((w) => (w / sum) * px.length);
      if (pos !== null) editor.commands.setLayoutColumnWidths?.({ pos, widths: seen });
      preview.clear();
      if (pos === null && now !== px && row.isConnected) glide(row, seen);
      if (now !== px && editor.isMounted) editor.focus(); // the press was kept from the text: undo needs it there
      // A press that moved nothing may be the first half of a double one: the line waits for the second.
      if (now !== px || !commit) hide();
    };
  };

  const even = (): void => {
    const at = shown;
    const pos = at && posOf(at.row);
    if (!at || pos === null) return;
    const columns = columnsOf(at.row);
    const px = columns.map((c) => rectOf(c).width);
    const sum = px.reduce((n, w) => n + w, 0) || 1;
    editor.commands.setLayoutColumnWidths?.({ pos, widths: columns.map(() => null) });
    const row = editor.tiptap.view.nodeDOM(pos);
    if (row instanceof HTMLElement)
      glide(
        row,
        px.map((w) => (w / sum) * px.length),
      );
    hide();
  };
  const add = (): void => {
    const at = shown;
    const pos = at && posOf(at.row);
    const node = pos === null ? null : editor.tiptap.state.doc.nodeAt(pos);
    if (!at || pos === null || !node) return;
    hide();
    let inside = pos + 2;
    for (let i = 0; i < at.index; i++) inside += node.child(i).nodeSize;
    editor.focus();
    editor.selection.set(inside + 1);
    editor.commands.addLayoutColumn?.({ side: "end" });
  };

  const show = (pair: Pair): void => {
    if (!editor.isEditable || !editor.isMounted || !pair.row.isConnected) return;
    hide();
    shown = pair;
    line = doc.createElement("div");
    line.className = "satrain-column-line";
    line.dir = pair.rtl ? "rtl" : "ltr";
    line.setAttribute("aria-hidden", "true"); // the block menu has the same for the keyboard and a screen reader
    for (let i = 0; i < 2; i++) {
      const share = doc.createElement("span");
      share.className = "satrain-column-line__share";
      line.append(share);
    }
    if (pair.row.childElementCount < COLUMN_COUNT.max) {
      const plus = doc.createElement("button");
      plus.type = "button";
      plus.tabIndex = -1;
      plus.className = "satrain-column-line__add";
      plus.dataset["tip"] = words.t("columns.add");
      plus.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      plus.addEventListener("click", add);
      line.append(plus);
    }
    line.addEventListener("pointerdown", drag);
    line.addEventListener("dblclick", even);
    line.addEventListener("pointerleave", hide);
    hostOf().append(line);
    place();
  };

  const over = (e: PointerEvent): void => {
    if (stop || e.buttons !== 0 || !editor.isEditable) return;
    const [target] = e.composedPath();
    if (line && target instanceof Node && line.contains(target)) return;
    const pair = pairAt(editor.tiptap.view.dom, target ?? null, e.clientX);
    clearTimeout(timer);
    if (pair && e.pointerType !== "touch") {
      // The handle of a block may have come there meanwhile: then the pointer is on that.
      const still = (): boolean =>
        rootOf(root).elementFromPoint(e.clientX, e.clientY)?.matches(".satrain-columns") ?? false;
      timer = setTimeout(() => still() && show(pair), SHOW_MS);
    } else if (!pair && line) hide();
  };
  // A finger has nothing to hover with: a tap between two columns brings the line, and it can be dragged from then on.
  const tap = (e: PointerEvent): void => {
    if (e.pointerType !== "touch" || stop) return;
    const [target] = e.composedPath();
    if (line && target instanceof Node && line.contains(target)) return;
    const pair = pairAt(editor.tiptap.view.dom, target ?? null, e.clientX);
    if (pair) show(pair);
    else hide();
  };
  // A press anywhere else (the grip of a block lies in the same gap) ends it, also when it was only about to come.
  const press = (e: PointerEvent): void => {
    const [target] = e.composedPath();
    if (!stop && !(line && target instanceof Node && line.contains(target))) hide();
  };
  doc.addEventListener("pointerdown", press, { capture: true, passive: true });
  root.addEventListener("pointermove", over, { passive: true });
  root.addEventListener("pointerup", tap);
  doc.addEventListener("scroll", hide, { capture: true, passive: true });
  win.addEventListener("resize", hide);
  const changed = ({ transaction }: { transaction: { docChanged: boolean } }): void => {
    if (transaction.docChanged && !stop) hide();
  };
  editor.tiptap.on("transaction", changed as never);
  return () => {
    stop?.(false);
    hide();
    doc.removeEventListener("pointerdown", press, { capture: true });
    root.removeEventListener("pointermove", over);
    root.removeEventListener("pointerup", tap);
    doc.removeEventListener("scroll", hide, { capture: true });
    win.removeEventListener("resize", hide);
    editor.tiptap.off("transaction", changed as never);
  };
}
