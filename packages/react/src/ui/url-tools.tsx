import type { EventMap } from "@satrain/core";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { activeElementOf, rootOf } from "../geometry/dom-root.ts";
import { createPositionService } from "../geometry/position-service.ts";
import { Overlay } from "./overlay.tsx";
import { Button } from "./primitives.tsx";

/** A pasted lone URL (the `urlPaste` event). */
export interface Paste {
  readonly url: string;
  readonly from: number;
  readonly to: number;
  readonly canEmbed: boolean;
  readonly canBookmark: boolean;
  /** The `editor.version` it belongs to: after a later change its places are not true anymore. */
  readonly version?: number;
}

/** Props of {@link UrlPasteMenu}. */
export interface UrlPasteMenuProps {
  /**
   * A paste that happened before this component listened (events are not state: the gate hands it over). It listens a
   * moment after it is drawn, so a hand-over counts at any time, not only with the first drawing (EC-EMB-11).
   */
  readonly initial?: Paste | null;
}

/**
 * After a lone URL is pasted as a link: *Keep as link · Bookmark · Embed* (EC-EMB-11). The menu never takes focus:
 * typing on simply dismisses it; `↓` moves into it, `Esc` keeps the link.
 */
export function UrlPasteMenu({ initial = null }: UrlPasteMenuProps): React.JSX.Element | null {
  const { editor, rootRef } = useEditorContext();
  const [paste, setPaste] = useState<Paste | null>(null);
  const pasteVersion = useRef(editor.version);
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const offer = useCallback(
    (e: Paste | null): void => {
      if (!e || !(e.canBookmark || e.canEmbed)) return;
      if ((e.version ?? editor.version) !== editor.version) return; // written on since: no offer
      pasteVersion.current = editor.version;
      setPaste(e);
    },
    [editor],
  );
  useEffect(() => offer(initial), [initial, offer]);
  useEffect(() => {
    const off = editor.on("urlPaste", offer);
    const offSel = editor.on("change", () => {
      // The paste's own notification is deferred; only a subsequent edit invalidates its actions.
      if (editor.version !== pasteVersion.current) setPaste(null);
    });
    return () => {
      off();
      offSel();
    };
  }, [editor, offer]);
  useEffect(() => {
    if (!paste) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setPaste(null);
      else if (
        e.key === "ArrowDown" &&
        !(rootRef.current && activeElementOf(rootRef.current) instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        // The menu is a portal: search the tree the editor lives in (the document, or its shadow root).
        const tree = rootRef.current ? rootOf(rootRef.current) : document;
        tree.querySelector<HTMLElement>(".satrain-url-menu button")?.focus();
      } else if (
        !["ArrowDown", "ArrowUp", "Tab", "Enter", " "].includes(e.key) &&
        !e.ctrlKey &&
        !e.metaKey
      )
        setPaste(null);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [paste, rootRef]);

  const anchor = paste && editor.isMounted ? service.anchorFor(paste.from, paste.to) : null;
  const choose = (target: "embed" | "bookmark"): void => {
    if (paste) editor.embeds.convertLink(paste, target);
    setPaste(null);
    editor.focus();
  };
  return (
    <Overlay
      open={paste !== null}
      anchor={anchor}
      className="satrain-popover satrain-url-menu"
      role="menu"
      label={editor.t.t("link.menu")}
      placement="bottom-start"
      offset={6}
      onDismiss={() => setPaste(null)}
    >
      <div className="satrain-row">
        <Button
          role="menuitem"
          onClick={() => {
            setPaste(null);
            editor.focus();
          }}
        >
          {editor.t.t("link.keep")}
        </Button>
        {paste?.canBookmark ? (
          <Button role="menuitem" onClick={() => choose("bookmark")}>
            {editor.t.t("link.asBookmark")}
          </Button>
        ) : null}
        {paste?.canEmbed ? (
          <Button role="menuitem" onClick={() => choose("embed")}>
            {editor.t.t("link.asEmbed")}
          </Button>
        ) : null}
      </div>
    </Overlay>
  );
}

/** What the URL field was asked for (the `urlPrompt` event). */
export type Asked = EventMap["urlPrompt"];

/** The URL field behind the slash items "Embed" and "Bookmark". */
export function UrlPrompt({
  initial = null,
}: {
  /** A request from before this component listened; each one counts, as in {@link UrlPasteMenu}. */
  readonly initial?: Asked | null;
}): React.JSX.Element | null {
  const { editor, memory } = useEditorContext();
  const [target, setTarget] = useState<"embed" | "bookmark" | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const ask = useCallback(
    (e: Asked | null): void => {
      if (!e) return;
      setTarget(e.target);
      setValue(memory?.drafts.get(e.target) ?? "");
      setError(null);
    },
    [memory],
  );
  const taken = useRef<Asked | null>(null);
  useEffect(() => {
    if (initial === taken.current) return; // answered already: other notes of the editor do not ask again
    taken.current = initial;
    ask(initial);
  }, [initial, ask]);
  useEffect(() => editor.on("urlPrompt", ask), [editor, ask]);
  const { from } = editor.isMounted ? editor.selection.range() : { from: 0 };
  const anchor = target && editor.isMounted ? service.anchorFor(from, from) : null;
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (!target) return;
    const url = value.trim();
    // Nothing typed yet: Enter does nothing rather than calling an empty field a link that cannot be embedded.
    if (url === "") return;
    // A bare address (`youtube.com/watch?v=...`) is taken as https.
    const full = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
    if (!/^https?:\/\//i.test(full) || !editor.embeds.insert(target, full)) {
      setError(editor.t.t("embed.unsupported"));
      return;
    }
    memory?.drafts.delete(target);
    setTarget(null);
    editor.focus();
  };
  return (
    <Overlay
      open={target !== null}
      anchor={anchor}
      className="satrain-popover"
      role="dialog"
      label={editor.t.t(target === "embed" ? "block.embed" : "block.bookmark")}
      placement="bottom-start"
      manageFocus
      onDismiss={(reason) => {
        setTarget(null);
        if (reason !== "outside") editor.focus();
      }}
    >
      <form onSubmit={submit}>
        <div className="satrain-field">
          <label htmlFor="satrain-url-prompt">{editor.t.t("embed.url")}</label>
          <input
            id="satrain-url-prompt"
            className="satrain-input"
            type="url"
            inputMode="url"
            dir="ltr"
            value={value}
            aria-invalid={error ? "true" : undefined}
            onChange={(e) => {
              setValue(e.target.value);
              if (target) memory?.drafts.set(target, e.target.value);
            }}
          />
          {error ? (
            <span className="satrain-field-error" role="alert">
              {error}
            </span>
          ) : null}
        </div>
        <div className="satrain-row">
          <Button type="submit" variant="primary">
            {editor.t.t("embed.insert")}
          </Button>
        </div>
      </form>
    </Overlay>
  );
}
