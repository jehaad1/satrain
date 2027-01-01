import { describeLinkHost, isAllowedUrl, type LinkHost } from "@satrain/core";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { alongside } from "../geometry/alongside.ts";
import { holdSelection } from "../geometry/hold-selection.ts";
import { createPositionService } from "../geometry/position-service.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { linkRange, pressLink } from "./link-at.ts";
import { LinkCard } from "./link-card.tsx";
import { Popover } from "./popover.tsx";
import { Button, IconButton } from "./primitives.tsx";

/** Props of {@link LinkPopover}. */
export interface LinkPopoverProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** Set / edit / remove the link at the selection. Validates against the same URL policy the schema enforces. */
export function LinkPopover({ open, onClose }: LinkPopoverProps): React.JSX.Element | null {
  const { editor, rootRef, portalHost, memory, openLink } = useEditorContext();
  withAllMessages(editor.t);
  const t = editor.t;
  const [url, setUrl] = useState("");
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const range = useRef({ from: 0, to: 0 });
  const about = useRef("");
  // EC-LNK-03: the host people would read (punycode decoded) and a warning for look-alike hosts; the matcher is lazy.
  const [host, setHost] = useState<LinkHost | null>(null);
  useEffect(() => {
    if (!open || !isAllowedUrl(url.trim())) return setHost(null);
    let live = true;
    const timer = setTimeout(
      () => void describeLinkHost(url.trim()).then((h) => live && setHost(h)),
      150,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, url]);

  // Capture the selection and current href once per opening: focus leaves the editor while the field is used.
  const [anchor, setAnchor] = useState<ReturnType<typeof service.anchorFor> | null>(null);
  useEffect(() => {
    if (!open || !editor.isMounted) {
      setAnchor(null);
      return;
    }
    const { from, to } = editor.selection.get();
    range.current = { from, to };
    // With the caret in a link it is the whole link that is edited, and that the popover stands at.
    const words = linkRange(editor) ?? { from, to };
    // What was typed for this link before the popover was closed is there again (EC-OVL-21).
    const href = editor.activeState().linkHref ?? "";
    about.current = `link:${href}`;
    setUrl(memory?.drafts.get(about.current) ?? href);
    setInvalid(false);
    // The selection toolbar stays up beside the popover (it holds the words' formatting): the popover clears it too.
    const root = rootRef.current;
    const host = root ? portalHost(root).element : null;
    const bubble = (): Element | null => host?.querySelector(".satrain-bubble") ?? null;
    const own = (): Element | null => input.current?.closest(".satrain-popover") ?? null;
    setAnchor(alongside(service.anchorFor(words.from, words.to), bubble, own));
    const held = holdSelection(editor, [{ from: words.from, to: words.to }]);
    const letGo = (): void => {
      held();
      bubble()?.removeAttribute("data-aside");
    };
    if (!host) return letGo;
    // The toolbar moves on its own schedule (a scroll, a reflow): measure again whenever it has moved (EC-OVL-04).
    const watch = new MutationObserver((records) => {
      if (records.some((r) => (r.target as Element).classList.contains("satrain-bubble")))
        // as-ok: attribute records
        setAnchor((a) => (a ? { ...a } : a));
    });
    watch.observe(host, { subtree: true, attributes: true, attributeFilter: ["style"] });
    return () => {
      watch.disconnect();
      letGo();
    };
  }, [open, editor, service, rootRef, portalHost, memory]);
  const typed = (value: string): void => {
    setUrl(value);
    memory?.drafts.set(about.current, value);
  };
  const done = (): void => {
    memory?.drafts.delete(about.current);
    onClose();
  };
  const apply = (e: FormEvent): void => {
    e.preventDefault();
    const href = url.trim();
    if (href === "") {
      remove();
      return;
    }
    if (!isAllowedUrl(href, { schemes: ["http", "https", "mailto", "tel"] })) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    const { from, to } = range.current;
    editor.selection.set(from, to);
    editor.focus();
    if (from === to && !editor.isActive("link")) editor.commands.insertLink({ href });
    else editor.commands.setLink({ href });
    done();
  };
  const remove = (): void => {
    const { from, to } = range.current;
    editor.selection.set(from, to);
    editor.focus();
    editor.commands.unsetLink();
    done();
  };
  const hasLink = editor.activeState().linkHref !== null;

  const popover = (
    <Popover
      open={open}
      anchor={anchor}
      onDismiss={(reason) => {
        onClose();
        if (reason !== "outside") editor.focus();
      }}
      placement="bottom-start"
      label={t.t("mark.link")}
    >
      <form className="satrain-field satrain-link" onSubmit={apply} noValidate>
        <div className="satrain-row">
          <input
            ref={input}
            className="satrain-input"
            type="url"
            inputMode="url"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://"
            aria-label={t.t("link.url")}
            aria-invalid={invalid}
            aria-describedby={invalid ? "satrain-link-error" : undefined}
            value={url}
            onChange={(e) => {
              typed(e.target.value);
              setInvalid(false);
            }}
          />
          <Button type="submit" variant="primary">
            {t.t("common.confirm")}
          </Button>
          {hasLink ? (
            <>
              <Button type="button" onClick={remove}>
                {t.t("common.remove")}
              </Button>
              <IconButton
                icon="external-link"
                label={t.t("link.open")}
                onClick={() => pressLink(editor)}
              />
            </>
          ) : null}
        </div>
        {host && (host.unicode !== host.host || host.warning) ? (
          <div className="satrain-field-hint" dir="ltr">
            <bdi>{host.unicode}</bdi>
            {host.warning ? (
              <span className="satrain-chip" data-tone="warning" role="status" dir="auto">
                {t.t("link.hostMixed")}
              </span>
            ) : null}
          </div>
        ) : null}
        {invalid ? (
          <div id="satrain-link-error" className="satrain-field-error" role="alert">
            {t.t("link.invalid")}
          </div>
        ) : null}
      </form>
    </Popover>
  );
  return (
    <>
      <LinkCard hidden={open} onEdit={openLink} />
      {popover}
    </>
  );
}
