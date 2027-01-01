import type { MediaContext, SatrainEditor } from "@satrain/core";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { makeRoomFor, mediaBarAnchor } from "../geometry/media-bar.ts";
import { attachMediaKeys, beginMediaResize } from "../geometry/media-resize.ts";
import { pinToSide } from "../geometry/pin-side.ts";
import { rectOf } from "../geometry/rect.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { useOverlayHost } from "../hooks/use-overlay-host.ts";
import { MediaTools } from "./media-tools.tsx";
import { Overlay } from "./overlay.tsx";

/** Under this height (px) a bar would be taller than the picture: a shorter one is drawn. */
const SHORT = 80;

/** The bar to drag at one side of a selected image/video. */
function ResizeHandle({
  editor,
  media,
  figure,
  side,
}: {
  side: "start" | "end";
  editor: SatrainEditor;
  media: MediaContext;
  figure: HTMLElement;
}): React.JSX.Element | null {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const ctx = useEditorContext();
  const host = useOverlayHost(true);
  // On the picture's own side: the caption under it is not what is being resized.
  const picture = figure.querySelector(".satrain-media__frame") ?? figure;
  const right = (side === "end") === (ctx.dir !== "rtl");
  useLayoutEffect(
    () => (el ? pinToSide(el, picture, right ? "right" : "left") : undefined),
    [el, picture, right],
  );
  if (!host) return null;
  const node = (
    <div
      ref={setEl}
      className="satrain-media-handle"
      data-side={side}
      data-short={rectOf(picture).height < SHORT ? "" : undefined}
      // One value, so one slider: the bar at the start is a second place to take hold of it.
      {...(side === "end"
        ? {
            role: "slider",
            tabIndex: -1,
            "aria-label": editor.t.t("media.resize"),
            "aria-valuemin": 5,
            "aria-valuemax": 100,
            "aria-valuenow": media.width ?? 100,
          }
        : { "aria-hidden": true })}
      style={{ left: 0, top: 0 }}
      onPointerDown={(e) => beginMediaResize(editor, media, figure, e.nativeEvent, side)}
    />
  );
  return createPortal(node, host);
}

/** The element of the block at `pos`, or null (no block, or the editor is not mounted). */
function blockElement(editor: SatrainEditor, pos: number): HTMLElement | null {
  if (pos < 0 || !editor.isMounted) return null;
  const dom = editor.tiptap.view.nodeDOM(pos);
  return dom instanceof HTMLElement ? dom : null;
}

/**
 * Tools for the selected media block: align, full width, alternative text, download, delete; for an upload
 * placeholder: cancel / retry / remove. Pointer-first (buttons never take focus); `Alt+←/→` resizes from the keyboard.
 */
export function MediaControls({
  docked = false,
}: {
  /** The docked bar of a phone has the tools. */
  readonly docked?: boolean;
}): React.JSX.Element | null {
  const { editor, rootRef, dir } = useEditorContext();
  useEffect(() => attachMediaKeys(editor), [editor]);
  const media = useEditorState(editor, (e) => e.selection.media());
  const ui = useEditorState(editor, (e) => ({ editable: e.isEditable, focused: e.isFocused }));
  const [busy, setBusy] = useState(false);
  const pos = media?.pos ?? -1;
  // Attribute changes (an upload finishing, align, width, alternative text) make ProseMirror re-create the node's DOM:
  // re-resolve then.
  const domKey = `${media?.src ?? ""}|${media?.uploadId ?? ""}|${media?.align ?? ""}|${media?.width ?? ""}|${media?.alt ?? ""}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: domKey stands for the attributes that rebuild the DOM
  const kept = useMemo(() => blockElement(editor, pos), [editor, pos, domKey]);
  // Any other rebuild leaves the kept element out of the document: an anchor that is gone keeps the tools hidden (and
  // under the text that follows), so look the block up again.
  const figure = kept?.isConnected ? kept : blockElement(editor, pos);
  // The alt-text field takes focus from the editor: keep the tools open while it is in use.
  const visible = media !== null && ui.editable && (ui.focused || busy) && figure !== null;
  const uploading = media?.uploadId ? editor.uploads.stateOf(media.uploadId) !== null : false;
  const sized = media?.kind === "image" || media?.kind === "video";
  const barOpen = visible && !docked;
  const [mark, setMark] = useState<HTMLElement | null>(null);
  const inRow = !sized;
  const anchor = useMemo(
    () =>
      figure &&
      mediaBarAnchor({
        figure,
        inRow,
        rtl: dir === "rtl",
        bar: () => mark?.closest<HTMLElement>(".satrain-media-tools") ?? null,
      }),
    [figure, inRow, dir, mark],
  );
  useLayoutEffect(() => {
    const bar = mark?.closest<HTMLElement>(".satrain-media-tools");
    return bar && inRow && rootRef.current ? makeRoomFor(rootRef.current, bar) : undefined;
  }, [mark, inRow, rootRef]);

  return (
    <>
      <Overlay
        open={barOpen}
        anchor={anchor}
        className={`satrain-bubble satrain-media-tools${inRow ? " satrain-media-tools--row" : ""}`}
        role="toolbar"
        label={editor.t.t("media.align")}
        placement="bottom-start"
        offset={0}
        hideAway
      >
        <span ref={setMark} hidden />
        {media ? <MediaTools editor={editor} media={media} onBusy={setBusy} /> : null}
      </Overlay>
      {visible && media?.nodeSelected && sized && !uploading && figure ? (
        <>
          <ResizeHandle editor={editor} media={media} figure={figure} side="start" />
          <ResizeHandle editor={editor} media={media} figure={figure} side="end" />
        </>
      ) : null}
    </>
  );
}
