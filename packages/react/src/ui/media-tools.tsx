import type { MediaContext, SatrainEditor, UploadState } from "@satrain/core";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { activeElementOf } from "../geometry/dom-root.ts";
import { useCoarsePointer } from "../hooks/use-coarse-pointer.ts";
import { callKeyboard } from "./call-keyboard.ts";
import { Icon, type IconName } from "./icon.tsx";
import { AltSheet } from "./media-alt.tsx";
import { Menu } from "./menu.tsx";
import { IconButton, Separator } from "./primitives.tsx";
import { writeCaption } from "./write-caption.ts";

type Align = "start" | "center" | "end" | "full";

// module-state-ok: immutable lookup
const ALIGNS = [
  { value: "start", icon: "align-start", label: "media.alignStart" },
  { value: "center", icon: "align-center", label: "media.alignCenter" },
  { value: "end", icon: "align-end", label: "media.alignEnd" },
  { value: "full", icon: "width-full", label: "media.alignFull" },
] as const;

/** Start and end are sides of the text: on an Arabic page the lines of "start" stand on the right. */
const alignIcon = (editor: SatrainEditor, icon: (typeof ALIGNS)[number]["icon"]): IconName =>
  editor.dir !== "rtl"
    ? icon
    : icon === "align-start"
      ? "align-end"
      : icon === "align-end"
        ? "align-start"
        : icon;

/**
 * Alignment as one button that opens the choices: on a phone the whole bar has to fit 320 px of window with 44 px
 * targets. The menu takes the focus, so the bar is told to stay meanwhile (`onOpen`).
 */
function AlignMenu({
  editor,
  value,
  full,
  onOpen,
  onSelect,
}: {
  readonly editor: SatrainEditor;
  readonly value: string | null;
  readonly full: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly onSelect: (value: Align) => void;
}): React.JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const show = (el: HTMLElement | null): void => {
    setAnchor(el);
    onOpen(el !== null);
  };
  const choices = ALIGNS.filter((a) => full || a.value !== "full");
  return (
    <>
      <IconButton
        icon={alignIcon(editor, choices.find((a) => a.value === value)?.icon ?? "align-start")}
        label={editor.t.t("media.align")}
        tabIndex={-1}
        aria-haspopup="menu"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => show(e.currentTarget)}
      />
      {anchor ? (
        <Menu
          open
          anchor={anchor}
          label={editor.t.t("media.align")}
          items={choices.map((a) => ({
            id: a.value,
            label: editor.t.t(a.label),
            icon: <Icon name={alignIcon(editor, a.icon)} />,
            checked: a.value === value,
          }))}
          onDismiss={(reason) => {
            show(null);
            if (reason !== "outside") editor.focus(); // a press beside it keeps the focus where it went
          }}
          onSelect={(id) => {
            const choice = choices.find((a) => a.value === id);
            show(null);
            if (choice) onSelect(choice.value);
            editor.focus();
          }}
        />
      ) : null}
    </>
  );
}

const update = (
  editor: SatrainEditor,
  media: MediaContext,
  attrs: Record<string, unknown>,
): void => {
  const args = { pos: media.pos, attrs };
  if (media.kind === "image") editor.commands.updateImage(args);
  else if (media.kind === "video") editor.commands.updateVideo(args);
  else if (media.kind === "audio") editor.commands.updateAudio(args);
  else editor.commands.updateFile(args);
};

const ACCEPT: Readonly<Record<string, string>> = {
  image: "image/*",
  video: "video/*",
  audio: "audio/*",
};

/** "Choose the file again" for an interrupted upload whose bytes were not kept (EC-STO-12). */
function ChooseFileButton({
  editor,
  uploadId,
  kind,
  onPick,
}: {
  editor: SatrainEditor;
  uploadId: string;
  kind: string;
  onPick: () => void;
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <IconButton
        icon="upload"
        label={editor.t.t("upload.chooseFile")}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => input.current?.click()}
      />
      <input
        ref={input}
        type="file"
        hidden
        tabIndex={-1}
        accept={ACCEPT[kind] ?? ""}
        aria-label={editor.t.t("upload.chooseFile")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void editor.uploads.attachFile(uploadId, file).then(onPick);
        }}
      />
    </>
  );
}

/** Props of {@link MediaTools}. */
export interface MediaToolsProps {
  readonly editor: SatrainEditor;
  readonly media: MediaContext;
  /** In the docked bar of a phone: the alternative text is asked for in a sheet. */
  readonly docked?: boolean;
  /** A field or a menu of the tools has the focus: what they stand in must stay. */
  readonly onBusy: (busy: boolean) => void;
}

/**
 * What can be done with the selected picture, video, sound or file: align, alternative text, download, delete; for one
 * that is still arriving: cancel, retry, remove. They stand over it, or in the docked bar of a phone.
 */
export function MediaTools({
  editor,
  media,
  docked = false,
  onBusy,
}: MediaToolsProps): React.JSX.Element {
  const [altOpen, setAltOpen] = useState(false);
  const [altAt, setAltAt] = useState<HTMLElement | null>(null);
  const coarse = useCoarsePointer(typeof window === "undefined" ? null : window);
  const [alt, setAlt] = useState("");
  /** What was typed and is not written yet. */
  const typed = useRef<string | null>(null);
  // `requireAlt`: selecting an image that has no alternative text (and is not marked decorative) asks for one.
  const needsAlt =
    !docked &&
    media.kind === "image" &&
    media.requireAlt &&
    media.alt === null &&
    media.src !== null &&
    media.nodeSelected;
  const askKey = needsAlt ? `${media.pos}` : "";
  const busy = useRef(onBusy);
  busy.current = onBusy;
  const showAlt = (open: boolean): void => {
    setAltOpen(open);
    onBusy(open);
  };
  useEffect(() => {
    setAltOpen(askKey !== "");
    busy.current(askKey !== "");
    setAlt(media.alt ?? "");
  }, [media.alt, askKey]);
  const t = (key: Parameters<SatrainEditor["t"]["t"]>[0]): string => editor.t.t(key);
  const writeAlt = (text: string | null): void => {
    typed.current = null;
    const next = text?.trim() ? text : null;
    // Left as it was: a picture without words does not lose its mark for being decorative.
    if (text !== null && text !== (media.alt ?? "")) update(editor, media, { alt: next });
  };
  /** A picture that says nothing: whoever has it read aloud is not stopped by it. */
  const decorate = (): void => {
    typed.current = null;
    setAlt("");
    showAlt(false);
    update(editor, media, { alt: media.alt === "" ? null : "" });
    editor.focus();
  };
  const remove = (): void => {
    if (media.uploadId) editor.uploads.cancel(media.uploadId);
    else editor.commands.deleteSelection();
    editor.focus();
  };
  const stateNow = (): UploadState | null =>
    media.uploadId ? editor.uploads.stateOf(media.uploadId) : null;
  const state = useSyncExternalStore(editor.uploads.subscribe, stateNow, stateNow);
  const sized = media.kind === "image" || media.kind === "video";
  const aligned = sized || media.kind === "audio";
  const act = (fn: () => void) => ({
    ...(docked ? {} : { tabIndex: -1 }),
    onMouseDown: (e: React.MouseEvent): void => e.preventDefault(),
    onClick: fn,
  });
  const setAlign = (value: Align): void => {
    update(editor, media, { align: media.align === value ? null : value });
  };
  return (
    <>
      {state === "uploading" ? (
        <IconButton icon="x" label={t("upload.cancel")} {...act(remove)} />
      ) : null}
      {media && (state === "failed" || state === "interrupted") ? (
        <>
          {/* A picture says so itself, with the button in its place; the row of a file has no room for one. */}
          {state === "interrupted" && media.kind === "file" && media.uploadId ? (
            <ChooseFileButton
              editor={editor}
              uploadId={media.uploadId}
              kind={media.kind}
              onPick={() => editor.focus()}
            />
          ) : null}
          {state === "failed" && media.kind === "file" && media.uploadId ? (
            <IconButton
              icon="refresh"
              label={t("upload.retry")}
              {...act(() => media.uploadId && editor.uploads.retry(media.uploadId))}
            />
          ) : null}
          <IconButton icon="trash" label={t("upload.remove")} {...act(remove)} />
        </>
      ) : null}
      {state === null ? (
        <>
          {aligned ? (
            <>
              {coarse ? (
                <AlignMenu
                  editor={editor}
                  value={media.align}
                  full={sized}
                  onOpen={onBusy}
                  onSelect={setAlign}
                />
              ) : (
                ALIGNS.filter((a) => sized || a.value !== "full").map((a) => (
                  <IconButton
                    key={a.value}
                    icon={alignIcon(editor, a.icon)}
                    label={t(a.label)}
                    pressed={media.align === a.value}
                    {...act(() => setAlign(a.value))}
                  />
                ))
              )}
              <Separator />
            </>
          ) : null}
          {aligned ? (
            <IconButton
              icon="caption"
              label={t("media.captionName")}
              pressed={(editor.tiptap.state.doc.nodeAt(media.pos)?.content.size ?? 0) > 0}
              {...act(() => writeCaption(editor, media.pos))}
            />
          ) : null}
          {media.kind === "image" ? (
            altOpen && !docked ? (
              <>
                <input
                  className="satrain-input satrain-media-alt"
                  aria-label={t("media.alt")}
                  placeholder={t(media.requireAlt ? "media.altPrompt" : "media.alt")}
                  aria-required={media.requireAlt || undefined}
                  value={alt}
                  // biome-ignore lint/a11y/noAutofocus: the user just asked to edit the alternative text
                  autoFocus
                  onChange={(e) => {
                    typed.current = e.target.value;
                    setAlt(e.target.value);
                  }}
                  onBlur={(e) => {
                    writeAlt(typed.current);
                    // Another window came to the front: the field is still where the person is.
                    if (activeElementOf(e.currentTarget) !== e.currentTarget) showAlt(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape"))
                      return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === "Enter") writeAlt(typed.current);
                    else setAlt(media.alt ?? "");
                    typed.current = null; // the focus goes to the text, which leaves the field
                    showAlt(false);
                    editor.focus();
                  }}
                />
                <IconButton
                  icon="eye"
                  label={t("media.decorative")}
                  pressed={media.alt === ""}
                  {...act(decorate)}
                />
              </>
            ) : (
              <>
                <IconButton
                  icon="alt"
                  label={t("media.alt")}
                  pressed={media.alt !== null}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    showAlt(true);
                    if (!docked) return;
                    setAltAt(e.currentTarget);
                    callKeyboard(e.currentTarget);
                  }}
                />
              </>
            )
          ) : null}
          {media.src ? (
            <a
              className="satrain-btn"
              data-variant="ghost"
              data-icon-only=""
              href={media.src}
              download={media.name ?? ""}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => editor.uploads.follow(e, e.currentTarget, media.kind)}
              aria-label={t("media.download")}
              title={t("media.download")}
              tabIndex={-1}
            >
              <Icon name="download" />
            </a>
          ) : null}
          <IconButton icon="trash" label={t("upload.remove")} {...act(remove)} />
        </>
      ) : null}
      {altAt ? (
        <AltSheet
          editor={editor}
          anchor={altAt}
          value={media.alt ?? ""}
          decorative={media.alt === ""}
          onDecorative={() => {
            setAltAt(null);
            decorate();
          }}
          onClose={(text) => {
            setAltAt(null);
            showAlt(false);
            if (text !== undefined) writeAlt(text);
            editor.focus();
          }}
        />
      ) : null}
    </>
  );
}
