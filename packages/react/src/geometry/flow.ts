import { detectDir, type SatrainEditor } from "@satrain/core";
import { scrollParent } from "./autoscroll.ts";
import { durationOf, type Flow, flows, type Launch } from "./flow-of.ts";
import { rectOf } from "./rect.ts";

interface Place {
  readonly left: number;
  readonly top: number;
}
// module-state-ok: immutable constants
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/** More blocks than this on screen, and only the outer ones move. */
const MOST = 240;

interface StepLike {
  readonly slice?: {
    readonly openStart: number;
    readonly openEnd: number;
    readonly content: { readonly firstChild: { readonly isInline: boolean } | null };
  };
  readonly from?: number;
  readonly to?: number;
  readonly attr?: string;
}

/** Does this change move blocks (and not only letters)? */
function moves(tr: {
  readonly docChanged: boolean;
  readonly steps: readonly unknown[];
  readonly docs: readonly {
    resolve(pos: number): {
      readonly parent: { readonly inlineContent: boolean };
      sameParent(o: never): boolean;
    };
  }[];
  getMeta(key: string): unknown;
}): boolean {
  if (tr.getMeta("satrainToggleState$") !== undefined) return true;
  if (!tr.docChanged) return false;
  return tr.steps.some((raw, i) => {
    const step = raw as StepLike; // as-ok: every step has a subset of these fields
    if (step.attr !== undefined) return step.attr === "indent" || step.attr === "open";
    const { slice, from, to } = step;
    if (!slice || from === undefined || to === undefined) return false;
    if (slice.openStart > 0 || slice.openEnd > 0) return true;
    if (slice.content.firstChild && !slice.content.firstChild.isInline) return true;
    const doc = tr.docs[i];
    if (!doc || from === to) return false;
    const $from = doc.resolve(from);
    return !$from.parent.inlineContent || !$from.sameParent(doc.resolve(to) as never);
  });
}

/** The blocks on and near the screen, outer ones first. */
function onScreen(dom: Element, height: number): { el: HTMLElement; id: string }[] {
  const kids = dom.children;
  let lo = 0;
  let hi = kids.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const kid = kids[mid];
    if (kid && rectOf(kid).bottom > -height) hi = mid;
    else lo = mid + 1;
  }
  const outer: HTMLElement[] = [];
  for (let i = lo; i < kids.length; i++) {
    const kid = kids[i] as HTMLElement;
    if (rectOf(kid).top > height * 2) break;
    outer.push(kid);
  }
  // A table moves with the box it scrolls in, which would cut it off.
  const own = (el: HTMLElement): string | undefined =>
    (el.matches(".tableWrapper") ? el.querySelector<HTMLElement>("table") : el)?.dataset["id"];
  const all = outer.flatMap((el) => [
    el,
    ...[...el.querySelectorAll<HTMLElement>("[data-id]:not(table), .tableWrapper")],
  ]);
  return (all.length > MOST ? outer : all).flatMap((el) => {
    const id = own(el);
    return id ? [{ el, id }] : [];
  });
}

/** The upper edge of what is seen of `el` when the page (or the panel it scrolls in) is scrolled down, else `null`. */
function scrolledEdge(el: HTMLElement): number | null {
  const scroller = scrollParent(el);
  if (
    scroller &&
    scroller !== el.ownerDocument.documentElement &&
    scroller !== el.ownerDocument.body
  )
    return scroller.scrollTop > 0 ? Math.max(0, scroller.getBoundingClientRect().top) : null;
  return (el.ownerDocument.scrollingElement?.scrollTop ?? 0) > 0 ? 0 : null;
}

/** The words a new block shows were already on the screen, at the end of one that has lost them: a block was cut in two. */
function cutOff(words: string, old: ReadonlyMap<string, string>, now: readonly Seen[]): boolean {
  return now.some(({ el, id }) => {
    const had = old.get(id);
    return had?.endsWith(words) === true && had !== el.textContent;
  });
}

interface Seen {
  readonly el: HTMLElement;
  readonly id: string;
  readonly place: Place;
  readonly bottom: number;
}

/**
 * The block the browser holds still when something changes above it: the first one seen in a page scrolled down (the
 * innermost, when its container starts above the edge). What moves with it does not move for the eye.
 */
function heldBlock(blocks: readonly Seen[], dom: HTMLElement, originTop: number): Seen | null {
  const edge = scrolledEdge(dom);
  if (edge === null) return null;
  let held: Seen | null = null;
  for (const block of blocks) {
    if (originTop + block.bottom <= edge) continue;
    if (held && (originTop + held.place.top >= edge || !held.el.contains(block.el))) break;
    held = block;
  }
  return held;
}

/** The left edge that puts the side where reading starts at that side of the copy (a block is wider than its copy). */
function startOf(el: HTMLElement, at: Launch): number {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  // An Arabic line in an English page reads from the right, whatever `direction` says.
  const line = style?.unicodeBidi === "plaintext" ? detectDir(el.textContent ?? "") : null;
  return (line ?? style?.direction) === "rtl" ? at.right - rectOf(el).width : at.left;
}

/** Start the flow of an editor. One per editor: a second call gives the same one. */
export function attachFlow(editor: SatrainEditor): Flow {
  const running = flows.get(editor);
  if (running) return running;
  const { tiptap } = editor;
  let was: Map<string, Place> | null = null;
  let said: ReadonlyMap<string, string> = new Map();
  let held: Seen | null = null;
  let launched: { ids: ReadonlySet<string>; at: Launch } | null = null;
  const live = new Map<Element, Animation>();
  const settled = new Set<() => void>();

  const origin = (): Place => rectOf(tiptap.view.dom);
  const read = (): Seen[] => {
    const { dom } = tiptap.view;
    const o = origin();
    return onScreen(dom, dom.ownerDocument.documentElement.clientHeight).flatMap(({ el, id }) => {
      const r = rectOf(el);
      // In a closed toggle: not seen, so it is nowhere yet.
      if (r.width === 0 && r.height === 0) return [];
      const place = { left: r.left - o.left, top: r.top - o.top };
      return [{ el, id, place, bottom: r.bottom - o.top }];
    });
  };
  const before = ({ transaction }: { transaction: unknown }): void => {
    was = null;
    if (!editor.isMounted || tiptap.view.composing) return;
    const { dom } = tiptap.view;
    // A drag aims by where things are: nothing slides under it.
    if (dom.closest("[data-dragging]")) return;
    if (dom.ownerDocument.hidden || typeof dom.animate !== "function") return;
    if (!moves(transaction as Parameters<typeof moves>[0]) || !durationOf(dom)) return;
    const seen = read();
    held = heldBlock(seen, dom, origin().top);
    was = new Map(seen.map((b) => [b.id, b.place]));
    said = new Map(seen.map((b) => [b.id, b.el.textContent ?? ""]));
  };
  const play = (el: HTMLElement, frames: Keyframe[], duration: number): void => {
    const run = el.animate(frames, { duration, easing: EASE });
    live.set(el, run);
    run.onfinish = run.oncancel = () => {
      if (live.get(el) !== run) return;
      live.delete(el);
      if (live.size === 0) for (const listener of settled) listener();
    };
  };
  const after = (): void => {
    const from = was;
    was = null;
    if (!from) return;
    // The places above were read with the running slides in them; from here on only the document counts.
    for (const run of [...live.values()]) run.cancel();
    const now = read();
    if (now.length > 0 && now.filter((b) => from.has(b.id)).length * 2 < now.length && !launched)
      return; // another page
    // A picture or a file comes in: its place is made at once, and the text under it stands still from then on
    // (EC-MED-17). Sliding, the words would go over the picture.
    if (now.some((b) => !from.has(b.id) && b.el.matches("[data-upload]"))) return;
    const still = held && now.find((b) => b.el === held?.el);
    const scrolled = still && held ? still.place.top - held.place.top : 0;
    const { dom } = tiptap.view;
    const duration = durationOf(dom);
    const o = origin();
    const flight = launched;
    launched = null;
    const carried = new Map<string, Place>();
    const inFlight = new Set<string>();
    const height = dom.ownerDocument.documentElement.clientHeight;
    for (const { el, id, place } of now) {
      const outer = el.parentElement?.closest<HTMLElement>("[data-id]")?.dataset["id"];
      const base = (outer && carried.get(outer)) || { left: 0, top: 0 };
      // What is in a dropped block travels with it.
      if (flight && outer && inFlight.has(outer)) {
        inFlight.add(id);
        continue;
      }
      if (flight?.ids.has(id)) inFlight.add(id);
      const old =
        flight?.ids.has(id) === true
          ? { left: startOf(el, flight.at) - o.left, top: flight.at.top - o.top }
          : from.get(id);
      if (!old) {
        carried.set(id, base);
        const isNew = !outer || from.has(outer);
        // A new shell around known blocks (half of a cut list) is not new to the eye.
        const known = [...el.querySelectorAll<HTMLElement>("[data-id]")].some((k) =>
          from.has(k.dataset["id"] ?? ""),
        );
        const words = el.textContent ?? "";
        if (isNew && !known && words !== "" && !cutOff(words, said, now))
          play(el, [{ opacity: 0 }, { opacity: 1 }], duration);
        continue;
      }
      const left = old.left - place.left;
      const top = old.top + (flight?.ids.has(id) ? 0 : scrolled) - place.top;
      const dx = left - base.left;
      const dy = top - base.top;
      if (Math.hypot(dx, dy) < 1 || Math.abs(dy) > height * 1.5) {
        carried.set(id, base);
        continue;
      }
      carried.set(id, { left, top });
      play(el, [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }], duration);
    }
  };
  tiptap.on("beforeTransaction", before as never);
  tiptap.on("transaction", after as never);
  const flow: Flow = {
    launch(ids, at) {
      launched = { ids: new Set(ids), at };
    },
    running: () => live.size > 0,
    onSettled(listener) {
      settled.add(listener);
      return () => settled.delete(listener);
    },
    destroy() {
      tiptap.off("beforeTransaction", before as never);
      tiptap.off("transaction", after as never);
      for (const run of [...live.values()]) run.cancel();
      flows.delete(editor);
    },
  };
  flows.set(editor, flow);
  return flow;
}
