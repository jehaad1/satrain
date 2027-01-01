import type { EditorView, Transaction } from "../kernel/index.ts";
import type { PresenceUser } from "../sync/types.ts";
import { letterIdsOf } from "../sync/undo-letters.ts";
import { presenceColors } from "./ink.ts";
import {
  type Area,
  caretArea,
  cellAreas,
  clipOf,
  isAt,
  isMoving,
  type Origin,
  originOf,
  selectionAreas,
  sizeOf,
} from "./measure.ts";
import { createPresenceTracker, type Place } from "./tracker.ts";

/** How long a name stays after the person did something, ms. */
const NAME_MS = 2200;
/** After this long without anything a caret is dimmed, ms. */
const IDLE_MS = 60_000;
/** A caret glides when it moves less than this along its line, px; further away it is simply there. */
const GLIDE_PX = 320;

interface Figure {
  readonly caret: HTMLElement;
  readonly label: HTMLElement;
  readonly marks: HTMLElement;
  at: Area | null;
  nameTimer: ReturnType<typeof setTimeout> | undefined;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
}

/** The layer with everyone's carets, names and selections. */
export interface PresenceOverlay {
  setUsers(users: readonly PresenceUser[]): void;
  follow(...trs: readonly Transaction[]): void;
  destroy(): void;
}

/**
 * Other people's carets, drawn over the text and never in it: an element between two letters breaks the joining of
 * Arabic, moves words and ends a composition. The layer sits in the box of the text, so it scrolls with it. It measures
 * once per frame at most, and only when something changed.
 */
export function createPresenceOverlay(view: EditorView): PresenceOverlay {
  const dom = view.dom.ownerDocument;
  const window = dom.defaultView;
  const tracker = createPresenceTracker(() => letterIdsOf(view.state));
  const figures = new Map<string, Figure>();
  const layer = dom.createElement("div");
  layer.className = "satrain-presence";
  layer.setAttribute("aria-hidden", "true");
  let frame = 0;
  let destroyed = false;
  /** The next drawing follows a person's own move, not a change of the page. */
  let glide = false;
  /** Some selection was cut to what is on screen: scrolling shows more of it. */
  let cut = false;
  /** The page has just changed: what glides to its new place may begin only after this frame. */
  let changed = false;

  const draw = (): void => {
    frame = 0;
    if (destroyed || !view.dom.parentElement) return;
    if (layer.parentElement !== view.dom.parentElement) view.dom.parentElement.append(layer);
    const origin = originOf(layer);
    // All reading first, then all writing.
    const shown = [...tracker.places.values()].map((place) => {
      if (place.cells) return { place, ...cellAreas(view, place.from, place.to) };
      const range = selectionAreas(view, place.from, place.to);
      cut ||= range.cut;
      return {
        place,
        caret: caretArea(view, headOf(place), place.backward ? 1 : -1),
        range: range.areas,
      };
    });
    const top = clipOf(view.dom).top;
    const stack = new Map<string, Stack>();
    for (const { place, caret, range } of shown) {
      const figure = figures.get(place.user.id) ?? enter(place.user);
      dress(figure, place.user);
      figure.caret.dataset["pos"] = String(headOf(place)); // where to scroll to, for whoever wants to go there
      const local = caret && toLocal(caret, origin);
      moveTo(figure, local, glide);
      if (local && caret) {
        const spot = `${Math.round(local.x)}:${Math.round(local.y)}`;
        const names = stack.get(spot) ?? { above: 0, below: 0 };
        stack.set(spot, names);
        lay(figure, local, names, { above: (caret.y - top) / origin.scale, width: origin.width });
      }
      paint(
        figure.marks,
        range.map((r) => toLocal(r, origin)),
      );
      if (place.acted) {
        place.acted = false;
        speak(figure);
      }
    }
    glide = false;
    if (tracker.places.size > 0 && (changed || isMoving(view.dom))) schedule();
    changed = false;
    for (const [id, figure] of figures) if (!tracker.places.has(id)) leave(id, figure);
  };
  const schedule = (): void => {
    if (frame === 0 && window) frame = window.requestAnimationFrame(draw);
  };

  const enter = (user: PresenceUser): Figure => {
    const caret = dom.createElement("div");
    caret.className = "satrain-presence-caret";
    caret.dataset["user"] = user.id;
    const label = dom.createElement("span");
    label.className = "satrain-presence-label";
    caret.append(label);
    const marks = dom.createElement("div");
    marks.className = "satrain-presence-marks";
    marks.dataset["user"] = user.id;
    layer.append(marks, caret);
    const figure: Figure = {
      caret,
      label,
      marks,
      at: null,
      nameTimer: undefined,
      idleTimer: undefined,
    };
    figures.set(user.id, figure);
    return figure;
  };
  const leave = (id: string, figure: Figure): void => {
    figures.delete(id);
    clearTimeout(figure.nameTimer);
    clearTimeout(figure.idleTimer);
    for (const el of [figure.caret, figure.marks]) {
      el.dataset["gone"] = "";
      setTimeout(() => el.remove(), 250);
    }
  };
  /** The name comes out, and goes when the person is quiet. */
  const speak = (figure: Figure): void => {
    const { caret } = figure;
    caret.dataset["named"] = "";
    delete caret.dataset["idle"];
    clearTimeout(figure.nameTimer);
    clearTimeout(figure.idleTimer);
    figure.nameTimer = setTimeout(() => {
      delete caret.dataset["named"];
    }, NAME_MS);
    figure.idleTimer = setTimeout(() => {
      caret.dataset["idle"] = "";
    }, IDLE_MS);
  };

  // The layer lets every click through, so the name on hover comes from the pointer's place.
  const hover = (event: PointerEvent): void => {
    for (const { caret, at } of figures.values()) {
      if (at && isAt(caret, event.clientX, event.clientY)) caret.dataset["hover"] = "";
      else delete caret.dataset["hover"];
    }
  };
  const onScroll = (event: Event): void => {
    const inside = event.target instanceof Node && view.dom.contains(event.target);
    if (inside || cut) schedule();
  };
  const sizes = window && "ResizeObserver" in window ? new window.ResizeObserver(schedule) : null;
  sizes?.observe(view.dom);
  view.dom.addEventListener("pointermove", hover, { passive: true });
  dom.addEventListener("scroll", onScroll, { capture: true, passive: true });

  return {
    setUsers(users) {
      tracker.update(users, view.state.doc);
      glide = true;
      schedule();
    },
    follow(...trs) {
      tracker.follow(...trs);
      if (!trs.some((tr) => tr.docChanged) || tracker.places.size === 0) return;
      changed = true;
      schedule();
    },
    destroy() {
      destroyed = true;
      if (frame) window?.cancelAnimationFrame(frame);
      for (const [id, figure] of [...figures]) leave(id, figure);
      sizes?.disconnect();
      view.dom.removeEventListener("pointermove", hover);
      dom.removeEventListener("scroll", onScroll, { capture: true });
      layer.remove();
    },
  };
}

const toLocal = (r: Area, { x, y, scale }: Origin): Area => ({
  x: (r.x - x) / scale,
  y: (r.y - y) / scale,
  width: r.width / scale,
  height: r.height / scale,
  rtl: r.rtl,
  whole: r.whole === true,
  cell: r.cell === true,
});

const headOf = (place: Place): number => (place.backward ? place.from : place.to);

const px = (n: number): string => `${Math.round(n * 100) / 100}px`;

function dress({ caret, label, marks }: Figure, user: PresenceUser): void {
  if (label.textContent !== user.name) label.textContent = user.name; // never markup
  caret.toggleAttribute("data-typing", user.typing === true);
  const colors = presenceColors(user.color);
  if (!colors) return;
  for (const el of [caret, marks]) el.style.setProperty("--satrain-presence-color", colors.color);
  caret.style.setProperty("--satrain-presence-ink", colors.ink);
}

/** Put the caret there: at once when the page changed, gliding when the person moved along the line. */
function moveTo(figure: Figure, to: Area | null, glide: boolean): void {
  const { caret, at } = figure;
  caret.toggleAttribute("data-hidden", to === null);
  figure.at = to;
  if (!to) return;
  const near =
    at !== null && Math.abs(at.y - to.y) < to.height / 2 && Math.abs(at.x - to.x) < GLIDE_PX;
  caret.toggleAttribute("data-glide", glide && near);
  caret.style.translate = `${px(to.x)} ${px(to.y)}`;
  caret.style.blockSize = px(to.height);
}

/** So much room the names at one place take already, px. */
interface Stack {
  above: number;
  below: number;
}

/**
 * Names of people at one place stand on each other. The ones that find no room above hang below: over the caret there is
 * the edge of the window, and over the page there are things of the host. Near the edge they turn inward.
 */
function lay(
  { caret, label }: Figure,
  at: Area,
  names: Stack,
  page: { readonly above: number; readonly width: number },
): void {
  const size = sizeOf(label);
  const height = size.height + 1;
  const room = names.above > 0 ? Math.min(page.above, at.y) : page.above;
  const side = room < names.above + height + 2 ? "below" : "above";
  caret.toggleAttribute("data-below", side === "below");
  caret.style.setProperty("--satrain-presence-lift", px(names[side]));
  names[side] += height;
  const beside = at.rtl ? at.x : page.width - at.x;
  caret.toggleAttribute("data-inward", size.width > beside !== at.rtl);
}

/** Reuse the boxes: a selection that grows by a line adds one element. */
function paint(marks: HTMLElement, areas: readonly Area[]): void {
  while (marks.childElementCount > areas.length) marks.lastElementChild?.remove();
  areas.forEach((area, i) => {
    let box = marks.children[i] as HTMLElement | undefined; // as-ok: only our own boxes are in here
    if (!box) {
      box = marks.ownerDocument.createElement("div");
      marks.append(box);
    }
    box.className = `satrain-presence-${area.whole ? "whole" : area.cell ? "cell" : "selection"}`;
    box.style.translate = `${px(area.x)} ${px(area.y)}`;
    box.style.inlineSize = px(area.width);
    box.style.blockSize = px(area.height);
  });
}
