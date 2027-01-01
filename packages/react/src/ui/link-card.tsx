import { describeLinkHost, type LinkHost } from "@satrain/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { createPositionService } from "../geometry/position-service.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { CopyButton } from "./copy-button.tsx";
import { Icon } from "./icon.tsx";
import { linkRange, pressLink } from "./link-at.ts";
import { Overlay } from "./overlay.tsx";
import { IconButton } from "./primitives.tsx";

/** An address as a person reads it: the host in its own letters, then the way on it. */
function readable(href: string, host: LinkHost | null): string {
  if (!host) return href.replace(/^(mailto|tel):/i, "");
  const rest = href.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "");
  return host.unicode + (rest === "/" ? "" : rest);
}

/**
 * What a link says when it is clicked while writing (EC-LNK-05): where it goes, and open, copy and edit. The caret stays
 * in the words: typing on, a press elsewhere, `Esc` or leaving the link put it away. A finger has the same in the docked
 * toolbar, so nothing covers the words there.
 */
export function LinkCard({
  hidden,
  onEdit,
}: {
  readonly hidden: boolean;
  readonly onEdit: () => void;
}): React.JSX.Element | null {
  const { editor, rootRef, memory } = useEditorContext();
  withAllMessages(editor.t);
  const t = editor.t;
  const [clicked, setClicked] = useState(false);
  const close = useCallback(() => setClicked(false), []);
  const [about, setAbout] = useState<{ href: string; host: LinkHost | null } | null>(null);
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const link = useEditorState(editor, (e) => (clicked && e.isEditable ? linkRange(e) : null));

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onClick = (e: MouseEvent): void => {
      const pressed = e.target instanceof Element ? e.target : null;
      if (pressed?.closest(".satrain-link-card")) return;
      const at = pressed?.closest(".satrain-prose a[href]") ?? null;
      // A click on it that does something else (Mod opens it, a finger, a comment on it) has no card.
      const plain = e.button === 0 && e.detail === 1 && !e.metaKey && !e.ctrlKey && !e.shiftKey;
      const finger = e instanceof PointerEvent && e.pointerType === "touch";
      setClicked(at !== null && plain && !finger && !at.closest("[data-thread-id]"));
    };
    const onKey = (e: KeyboardEvent): void => {
      const inWords = e.target instanceof Element && e.target.closest(".satrain-prose");
      if (inWords && !["Control", "Meta", "Alt", "Shift"].includes(e.key)) setClicked(false);
    };
    // The first click may come before this code listens (a slow network, a busy start): it counts.
    const coarse = root.ownerDocument.defaultView?.matchMedia?.("(pointer: coarse)").matches;
    if (memory?.pressed?.matches(".satrain-prose a[href]") && !coarse) setClicked(true);
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKey);
    };
  }, [rootRef, memory]);

  // Left the link: it is over, also when the caret comes back. The click is told before the caret has moved to it.
  const inside = clicked && link !== null;
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !inside) setClicked(false);
    was.current = inside;
  }, [inside]);

  const href = link?.href ?? null;
  useEffect(() => {
    if (href === null) return setAbout(null);
    let live = true;
    void describeLinkHost(href).then((host) => live && setAbout({ href, host }));
    return () => {
      live = false;
    };
  }, [href]);

  const from = link?.from;
  const to = link?.to;
  const anchor = useMemo(
    () => (from === undefined || to === undefined ? null : service.anchorFor(from, to)),
    [service, from, to],
  );
  // Not before the address can be read: nothing in it changes its size.
  const open = !hidden && href !== null && about?.href === href;
  if (!open || !about) return null;
  return (
    <Overlay
      open
      anchor={anchor}
      onDismiss={close}
      closedBy="caret"
      placement="bottom-start"
      className="satrain-popover satrain-link-card"
      role="group"
      label={t.t("mark.link")}
    >
      <button
        type="button"
        className="satrain-btn satrain-link-card__address"
        aria-label={`${t.t("link.open")}: ${readable(href, about.host)}`}
        data-tip={t.t("link.open")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pressLink(editor)}
      >
        <bdi dir="ltr">{readable(href, about.host)}</bdi>
        <Icon name="external-link" />
      </button>
      <CopyButton text={() => href} label={t.t("link.copy")} done={t.t("link.copied")} />
      <IconButton
        icon="pencil"
        label={t.t("link.edit")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          close();
          onEdit();
        }}
      />
      {about.host?.warning ? (
        <span className="satrain-chip" data-tone="warning" role="status">
          {t.t("link.hostMixed")}
        </span>
      ) : null}
    </Overlay>
  );
}
