import type { DropLine } from "../geometry/drop-target.ts";
import { fixedShift } from "../geometry/fixed-shift.ts";
import { durationOf, type Launch } from "../geometry/flow-of.ts";
import { rectOf } from "../geometry/rect.ts";

/** What a drag shows: a small copy at the pointer and the line where the blocks will go. */
export interface DragLook {
  follow(x: number, y: number): void;
  aim(line: DropLine | null): void;
  copying(on: boolean): void;
  /** Where the copy is now. */
  place(): Launch | null;
  /** Take both away; `home`: the copy goes back to where it was picked up. */
  end(home?: { readonly left: number; readonly top: number } | null): void;
}

/** A block that no copy can show, by its sign and its name. */
export interface BlockSign {
  readonly icon: Element | null;
  readonly name: string;
}

// module-state-ok: immutable constants
/** The copy hangs below the pointer, so the gap aimed at is never covered; a finger covers what is below it. */
const HANG = { x: 14, y: 18, finger: 36 } as const;

/** Blocks that are only words: their copy is a line of them. Everything else is recognized by how it looks. */
// module-state-ok: immutable selector
const WORDS = "p, h1, h2, h3, h4, h5, h6, li, ul, ol, .satrain-toggle";
/** The room a small picture of a block may take. */
// module-state-ok: immutable constants
const PICTURE = { width: 288, height: 176 } as const;

/** What a copy cannot show or must not start again (a frame of another site, a film) stands in it as a still box. */
function hold(copy: HTMLElement): void {
  for (const el of copy.querySelectorAll<HTMLElement>("iframe, object, embed, audio, canvas")) {
    const box = copy.ownerDocument.createElement("div");
    box.className = "satrain-drag-ghost__still";
    el.replaceWith(box);
  }
  for (const film of copy.querySelectorAll("video")) {
    film.removeAttribute("autoplay");
    film.preload = "metadata";
  }
}

/**
 * A block with a shape of its own (a database, a table, a picture, columns) as it stands on the page, made small. It is
 * laid out at its own width, which a box that asks its container how wide it is needs to be there at all.
 */
function picture(source: HTMLElement, body: HTMLElement, copy: HTMLElement, rtl: boolean): void {
  const box = rectOf(source);
  if (box.width < 1 || box.height < 1) return;
  const scale = Math.min(1, PICTURE.width / box.width);
  hold(copy);
  copy.style.inlineSize = `${box.width}px`;
  copy.style.maxInlineSize = "none"; // the small card must not shrink it before `scale` does
  // The air above a block, also that of the first box in it, belongs to the page.
  for (let el: Element | null = copy; el instanceof HTMLElement; el = el.firstElementChild)
    el.style.marginBlockStart = "0";
  copy.style.flex = "none";
  copy.style.scale = String(scale);
  copy.style.transformOrigin = rtl ? "100% 0" : "0 0";
  const tall = box.height * scale;
  body.dataset["look"] = tall > PICTURE.height ? "cut" : "whole";
  body.style.inlineSize = `${box.width * scale}px`;
  body.style.blockSize = `${Math.min(tall, PICTURE.height)}px`;
}

/** Build the copy and the line in `host`. */
export function createDragLook(
  host: HTMLElement,
  source: HTMLElement | null,
  count: number,
  rtl: boolean,
  finger = false,
  sign: BlockSign | null = null,
): DragLook {
  const doc = host.ownerDocument;
  const card = doc.createElement("div");
  card.className = "satrain-drag-ghost";
  card.dir = rtl ? "rtl" : "ltr";
  card.setAttribute("aria-hidden", "true");
  if (source && sign) {
    const named = doc.createElement("div");
    named.className = "satrain-drag-ghost__named";
    const name = doc.createElement("span");
    name.dir = "auto";
    name.textContent = sign.name;
    named.append(...(sign.icon ? [sign.icon] : []), name);
    card.append(named);
  } else if (source) {
    const copy = source.cloneNode(true) as HTMLElement;
    for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
      for (const name of ["id", "data-id", "contenteditable"]) el.removeAttribute(name);
      el.classList.remove("satrain-block-selected", "ProseMirror-selectednode");
    }
    const body = doc.createElement("div");
    // The rules of the page (type, lists, tables) hold in the copy too.
    body.className = "satrain-prose";
    const list = source.parentElement;
    if (source.tagName === "LI" && list) {
      const shell = list.cloneNode(false) as HTMLElement;
      shell.removeAttribute("data-id");
      const start = [...list.children].indexOf(source) + (Number(list.getAttribute("start")) || 1);
      if (list.tagName === "OL") shell.setAttribute("start", String(start));
      // A deeper level has another bullet, and takes its direction from the list around it.
      const is = doc.defaultView?.getComputedStyle(list);
      shell.style.listStyleType = is?.listStyleType ?? "";
      shell.dir = is?.direction ?? "";
      shell.append(copy);
      body.append(shell);
    } else {
      body.append(copy);
      if (!source.matches(WORDS)) picture(source, body, copy, rtl);
    }
    card.append(body);
  }
  if (count > 1) {
    const badge = doc.createElement("span");
    badge.className = "satrain-drag-count";
    badge.textContent = String(count);
    card.append(badge);
  }
  const line = doc.createElement("div");
  line.className = "satrain-drop-indicator";
  line.hidden = true;
  host.append(line, card);
  // The page under the pointer is what is aimed at, never the copy or the line (the portal makes its children solid).
  card.style.pointerEvents = "none";
  line.style.pointerEvents = "none";
  let { width, height } = rectOf(card);

  return {
    follow(x, y) {
      // On the reading side of the pointer; at the window's edge (above a finger: at its top) it stays whole.
      if (!width) ({ width, height } = rectOf(card));
      const win = doc.defaultView?.innerWidth ?? 0;
      const left = Math.max(4, Math.min(rtl ? x - HANG.x - width : x + HANG.x, win - width - 4));
      const top = finger ? Math.max(4, y - HANG.finger - height) : y + HANG.y;
      const shift = fixedShift(host);
      card.style.translate = `${left + shift.x}px ${top + shift.y}px`;
    },
    aim(at) {
      if (!at) {
        line.hidden = true;
        return;
      }
      const upright = at.left === at.right;
      // It is in one gap or in the next, never on the text between them.
      line.dataset["axis"] = upright ? "y" : "x";
      line.hidden = false;
      const shift = fixedShift(host);
      line.style.transform = `translate(${at.left + shift.x - (upright ? 1 : 0)}px, ${at.top + shift.y - (upright ? 0 : 1)}px)`;
      line.style.width = upright ? "" : `${at.right - at.left}px`;
      line.style.height = upright ? `${at.bottom - at.top}px` : "";
    },
    copying(on) {
      card.toggleAttribute("data-copy", on);
    },
    place: () => (source ? rectOf(card) : null),
    end(home) {
      line.remove();
      const ms = home ? durationOf(card, "base") : 0;
      if (!home || !ms || typeof card.animate !== "function") {
        card.remove();
        return;
      }
      const shift = fixedShift(host);
      const back = `${home.left + shift.x}px ${home.top + shift.y}px`;
      card
        .animate([{}, { translate: back, opacity: 0 }], {
          duration: ms,
          easing: "ease-out",
        })
        .finished.catch(() => undefined)
        .then(() => card.remove());
    },
  };
}
