import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { activeElementOf } from "../geometry/dom-root.ts";
import { scrollsUnderKeyboard, useViewport } from "../geometry/viewport.ts";
import { DockContext } from "./dock-context.ts";
import { KeyboardFloor } from "./keyboard-floor.tsx";
import { pictureOf, useLeaving } from "./leave.ts";
import type { OverlayProps } from "./overlay-props.ts";
import { useSheetDrag } from "./use-sheet-drag.ts";

/** Props of {@link MobileDock}: an overlay's, without the place it hangs from. */
export type MobileDockProps = Omit<OverlayProps, "sheet">;

/** How long the sheet takes to go. */
const LEAVE_MS = 200;
const TYPING =
  "input:not([type=checkbox], [type=radio], [type=color], [type=file]), textarea, [contenteditable=true]";

/** The sheet slides out of the screen from wherever the finger left it, and the page behind it lights up. */
function slideAway(el: HTMLElement): (() => void) | null {
  const picture = pictureOf(el);
  const panel = picture?.querySelector<HTMLElement>(".satrain-dock");
  if (!picture || !panel) return null;
  const how = {
    duration: LEAVE_MS,
    easing: "cubic-bezier(0.4, 0, 0.9, 0.6)",
    fill: "forwards",
  } as const;
  panel.animate([{ translate: "0 calc(100% + 2rem)" }], how);
  picture.querySelector(".satrain-dock-shade")?.animate([{ opacity: 0 }], how);
  setTimeout(() => picture.remove(), LEAVE_MS);
  return () => picture.remove();
}

/**
 * The form of a menu or a popover on a phone: a sheet at the bottom of the screen, under the thumb. It takes the place of
 * the keyboard, or stands on it when there is something to type. A press beside it, `Esc` or a pull down closes it, and
 * the text has the caret and the keyboard again if it had them before.
 */
export function MobileDock({
  open,
  className,
  role,
  label,
  children,
  onDismiss,
  dir,
  manageFocus = false,
  id,
}: MobileDockProps): React.JSX.Element | null {
  const ctx = useEditorContext();
  const { editor } = ctx;
  const onOpen = useContext(DockContext);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [typing, setTyping] = useState(false);
  const win = ctx.rootRef.current?.ownerDocument.defaultView ?? null;
  const viewport = useViewport(win);
  const attach = useLeaving<HTMLDivElement>(slideAway);
  /** Was the person writing when this opened? */
  const writing = useRef(false);
  const wasOpen = useRef(false);
  /** Did a press begin on the shade? */
  const beside = useRef(false);
  if (open !== wasOpen.current) {
    wasOpen.current = open;
    beside.current = false;
    if (open) writing.current = editor.isFocused;
  }
  useEffect(() => {
    const root = ctx.rootRef.current;
    if (open && root) setHost(ctx.portalHost(root).element);
  }, [open, ctx]);
  useEffect(() => {
    if (!open) return;
    onOpen?.("sheet");
    return () => onOpen?.(null);
  }, [open, onOpen]);

  const dismiss = useRef<(reason: "escape" | "outside") => void>(() => undefined);
  dismiss.current = (reason) => {
    onDismiss?.(reason);
    if (reason === "outside" && writing.current) editor.focus();
  };
  useEffect(() => {
    if (!open || !win) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      dismiss.current("escape");
    };
    win.document.addEventListener("keydown", onKey, true);
    return () => win.document.removeEventListener("keydown", onKey, true);
  }, [open, win]);
  useEffect(() => {
    if (!panel) return;
    // Closed by a key, or by whoever opened it: the toolbar it hung from was hidden and could not take the focus back.
    return () => {
      const now = activeElementOf(ctx.rootRef.current ?? panel);
      const lost =
        !now ||
        now === now.ownerDocument.body ||
        panel.contains(now) ||
        now.closest("[data-away]") !== null; // the toolbar on its way out of sight
      if (lost && writing.current && editor.isMounted) editor.focus();
    };
  }, [panel, ctx, editor]);
  useEffect(() => {
    if (!panel) return;
    const look = (): void => setTyping(panel.querySelector(TYPING) !== null);
    look();
    // What is in a sheet may arrive after it (a late part, an editor that starts): then it stands on the keyboard too.
    const watch = new MutationObserver(look);
    watch.observe(panel, {
      subtree: true,
      childList: true,
      attributeFilter: ["contenteditable"],
    });
    return () => watch.disconnect();
  }, [panel]);
  useEffect(() => {
    if (!panel) return;
    const before = activeElementOf(panel);
    if (!manageFocus) {
      // Beside its words on a wide screen the text keeps the caret. Here its keyboard would cover all of the sheet.
      if (before && ctx.rootRef.current?.contains(before)) panel.focus({ preventScroll: true });
      return;
    }
    const field =
      panel.querySelector<HTMLElement>("[data-first][tabindex='-1']") ??
      panel.querySelector<HTMLElement>(`${TYPING}, button, [tabindex]:not([tabindex='-1'])`);
    // The search over a list waits: a keyboard would cover the very choices a finger is here for. The first key starts it.
    // After writing in another field Safari calls a tapped cell `:focus-visible` too, so a press counts first.
    const calm =
      field?.getAttribute("role") === "combobox" &&
      (Boolean(ctx.memory?.pressed) || !before?.matches(":focus-visible"));
    (calm ? panel : field)?.focus({ preventScroll: true });
    const start = (e: KeyboardEvent): void => {
      if (e.target !== panel || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(Escape|Tab|Shift)$/.test(e.key)) return;
      field?.focus({ preventScroll: true }); // a letter goes on into it by itself
      if (e.key.length === 1) return;
      e.preventDefault();
      field?.dispatchEvent(new KeyboardEvent(e.type, e));
    };
    if (calm) panel.addEventListener("keydown", start);
    return () => {
      panel.removeEventListener("keydown", start);
      // Whoever closed it may already have said where the focus goes.
      const now = activeElementOf(ctx.rootRef.current ?? panel);
      if (!now || now === now.ownerDocument.body) (before as HTMLElement | null)?.focus?.(); // as-ok: what had the focus can have it again
    };
  }, [panel, manageFocus, ctx]);
  useSheetDrag(panel, () => dismiss.current("outside"));

  if (!open || !host) return null;
  const root = ctx.rootRef.current;
  const floor = typing && viewport.keyboard && root && win && scrollsUnderKeyboard(win);
  const sheet = createPortal(
    <div ref={attach} className="satrain-dock-layer" dir={dir ?? ctx.dir}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a press beside the sheet; the keyboard has Esc */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard has Esc */}
      <div
        className="satrain-dock-shade"
        // The press that closes it does nothing to the page behind.
        onMouseDown={(e) => e.preventDefault()}
        // A sheet can open while a finger lifts: the click of that tap lands here and is not a press beside the sheet.
        onPointerDown={() => {
          beside.current = true;
        }}
        onClick={() => {
          if (beside.current) dismiss.current("outside");
        }}
      />
      <div
        ref={setPanel}
        id={id}
        tabIndex={-1}
        className="satrain-dock"
        {...(role ? { role, "aria-label": label } : {})}
        style={
          {
            "--satrain-keyboard-inset": `${typing ? viewport.keyboardInset : 0}px`,
          } as React.CSSProperties
        } // as-ok: CSS custom property carrier
      >
        <div className="satrain-dock-grab" aria-hidden="true" />
        <div className={`${className} satrain-dock-body`} data-ready="">
          {children}
        </div>
      </div>
    </div>,
    host,
  );
  return (
    <>
      {sheet}
      {floor ? <KeyboardFloor root={root} shaded /> : null}
    </>
  );
}
