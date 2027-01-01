import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { keyMoves } from "./key-moves.ts";
import { Overlay } from "./overlay.tsx";

/** How long the pointer rests on a control before its name shows. */
const REST_MS = 450;
/** Within this time of the last name, the next one shows at once: going along a toolbar reads like a list. */
const WARM_MS = 400;

/** What is opened, and stands over what was pointed at. The handle of a block and a line between columns only appear. */
const OPENED =
  ".satrain-menu, .satrain-popover, .satrain-sheet, [role=dialog], [role=menu], [role=listbox]";

interface Tip {
  readonly el: HTMLElement;
  readonly label: string;
  readonly keys: string | null;
}

/** A name that is there to be read already: a tooltip with the same words is for one that is cut. */
const saysAsMuch = (el: HTMLElement, label: string): boolean =>
  el.textContent?.trim() === label &&
  ![el, ...el.querySelectorAll("*")].some(
    (n) => n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0, // geometry-ok: whether its own words are cut
  );

const tipOf = (target: EventTarget | null): Tip | null => {
  const el = (target as Element | null)?.closest?.<HTMLElement>("[data-tip]"); // as-ok: checked by optional call
  const label = el?.dataset["tip"];
  return el && label && !saysAsMuch(el, label)
    ? { el, label, keys: el.dataset["tipKeys"] ?? null }
    : null;
};

const isOpen = (el: HTMLElement): boolean => el.getAttribute("aria-expanded") === "true";

/**
 * One tooltip for every control with `data-tip` in the editor and its floating parts: shown when the pointer rests on it
 * or the keyboard reaches it, at once while going from one control to the next. Never by finger or pen, never for a focus
 * that a press or a closing menu gave, and gone with a press, a key, a scroll or anything that opens. The control keeps
 * its own accessible name, so the tooltip is only for the eye.
 */
export function Tips({ first }: { readonly first?: EventTarget | null }): React.JSX.Element {
  const { rootRef, portalHost } = useEditorContext();
  const [tip, setTip] = useState<Tip | null>(null);
  const seed = useRef(first ?? null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const doc = root.ownerDocument;
    const host = portalHost(root).element;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    let on: HTMLElement | null = null;
    const hide = (): void => {
      clearTimeout(timer);
      if (on) last = Date.now();
      on = null;
      setTip(null);
    };
    const show = (next: Tip): void => {
      if (isOpen(next.el)) hide();
      else {
        on = next.el;
        setTip(next);
      }
    };
    const enter = (target: EventTarget | null): void => {
      const next = tipOf(target);
      if (next?.el === on) return;
      const warm = on !== null || Date.now() - last < WARM_MS;
      clearTimeout(timer);
      // A control whose list is open says nothing over it.
      if (!next || isOpen(next.el)) hide();
      else if (warm) show(next);
      else timer = setTimeout(() => show(next), REST_MS);
    };
    const over = (e: PointerEvent): void => {
      seed.current = null;
      if (e.pointerType !== "touch" && e.pointerType !== "pen" && e.buttons === 0) enter(e.target);
    };
    const keys = keyMoves(doc);
    const focus = (e: FocusEvent): void => {
      const [to] = e.composedPath();
      if (to instanceof Element && to.matches(":focus-visible") && keys.led(to)) enter(to);
    };
    // Called before the frame is painted: what opens is never seen with a name on top of it.
    const opened = new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof Element && (node.matches(OPENED) || node.querySelector(OPENED)))
            return flushSync(hide);
    });
    opened.observe(host, { childList: true });
    const places: readonly HTMLElement[] = [root, host];
    for (const place of places) {
      place.addEventListener("pointerover", over);
      place.addEventListener("pointerleave", hide);
      place.addEventListener("focusin", focus);
      place.addEventListener("focusout", hide);
    }
    for (const name of ["pointerdown", "keydown", "scroll"]) doc.addEventListener(name, hide, true);
    // What started this may be behind the pointer already: the name is of what is under it now. The seed stays until the
    // pointer moves on, for this effect can run again before the rest is over.
    const at = seed.current;
    if (at instanceof Node && places.some((place) => place.contains(at))) {
      const under = places.map((place) => place.querySelector("[data-tip]:hover")).find(Boolean);
      enter(under ?? at);
    }
    return () => {
      clearTimeout(timer);
      keys.stop();
      opened.disconnect();
      for (const place of places) {
        place.removeEventListener("pointerover", over);
        place.removeEventListener("pointerleave", hide);
        place.removeEventListener("focusin", focus);
        place.removeEventListener("focusout", hide);
      }
      for (const name of ["pointerdown", "keydown", "scroll"])
        doc.removeEventListener(name, hide, true);
    };
  }, [rootRef, portalHost]);
  return (
    <Overlay
      open={tip?.el.isConnected ?? false}
      anchor={tip?.el ?? null}
      className="satrain-tooltip"
      placement="top"
      offset={6}
    >
      <span className="satrain-tooltip__body" aria-hidden="true">
        {tip?.label}
        {tip?.keys ? (
          <kbd className="satrain-tooltip__key" dir="ltr">
            {tip.keys}
          </kbd>
        ) : null}
      </span>
    </Overlay>
  );
}
