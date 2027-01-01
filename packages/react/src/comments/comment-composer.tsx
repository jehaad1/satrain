import { build, type JSONObject, type SatrainEditor } from "@satrain/core";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent } from "../components/editor-content.tsx";
import { EditorProvider } from "../context/editor-provider.tsx";
import { MentionsContext } from "../context/mentions.ts";
import { useCreateEditor } from "../hooks/use-create-editor.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { InlineMenuGate } from "../lazy/gates.tsx";
import { Button, IconButton } from "../ui/primitives.tsx";

/** Props of {@link CommentComposer}. */
export interface CommentComposerProps {
  /** The editor the comment is about (labels, locale, direction). */
  readonly host: SatrainEditor;
  /** Persist the comment; resolve `false` to keep the draft (it failed). */
  readonly onSubmit: (
    body: JSONObject,
  ) => Promise<boolean | undefined> | boolean | undefined | undefined;
  /** The person gave up: with the button, or with `Esc`, which is easily pressed by accident (keep the draft then). */
  readonly onCancel?: (how: "button" | "escape") => void;
  /** What was written and not sent when the composer goes away; `null` for nothing. */
  readonly onLeave?: (draft: JSONObject | null) => void;
  /** One line with the button in it, for a reply under a thread. */
  readonly compact?: boolean;
  readonly placeholder?: string;
  readonly submitLabel?: string;
  /** Start from this body (editing a comment). */
  readonly initial?: JSONObject;
  readonly autoFocus?: boolean;
}

/**
 * A `comment`-preset editor with Submit / Cancel. `@` offers the people of the editor's `mentions`. `Mod-Enter` submits, `Esc` cancels. The draft survives a failed
 * submit (the host shows the error), never an empty one.
 * @example
 * ```tsx
 * import { CommentComposer } from "@satrain/react";
 *
 * export const Reply = () => (
 *   <CommentComposer
 *     host={editor}
 *     onSubmit={(body) => {
 *       save(body);
 *       return true;
 *     }}
 *   />
 * );
 * ```
 */
export function CommentComposer({
  host,
  onSubmit,
  onCancel,
  onLeave,
  compact = false,
  placeholder,
  submitLabel,
  initial,
  autoFocus = true,
}: CommentComposerProps): React.JSX.Element {
  withAllMessages(host.t);
  const editor = useCreateEditor(
    {
      preset: "comment",
      locale: host.locale,
      ...(placeholder ? { placeholder } : {}),
      ...(initial ? { content: initial } : {}),
    },
    [],
  );
  const around = useContext(MentionsContext);
  const source = useMemo(
    () => ({ ...(around ?? { host, directories: undefined }), peopleFirst: true }),
    [around, host],
  );
  // Read with every letter: the button is there from the first one, not after a rest.
  const empty = useEditorState(editor, (e) => e.isEmpty());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (autoFocus) editor.focus("end");
  }, [editor, autoFocus]);
  const alive = useRef(true);
  const left = useRef(onLeave);
  left.current = onLeave;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      left.current?.(editor.isEmpty() ? null : editor.getJSON({ compact: false }));
    };
  }, [editor]);

  const submit = async (): Promise<void> => {
    if (busy || editor.isEmpty()) return;
    setBusy(true);
    try {
      const kept = await onSubmit(editor.getJSON({ compact: false }));
      if (kept !== false && alive.current) editor.setContent(build.doc(build.p()));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const label = submitLabel ?? host.t.t("comment.submit");
  return (
    <EditorProvider
      editor={editor}
      className={compact ? "satrain-composer satrain-composer--line" : "satrain-composer"}
      onKeyDownCapture={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          void submit();
        } else if (e.key === "Escape" && onCancel) {
          e.stopPropagation();
          onCancel("escape");
        }
      }}
    >
      <EditorContent editor={editor} className="satrain-composer__input" />
      <MentionsContext.Provider value={source}>
        <InlineMenuGate />
      </MentionsContext.Provider>
      {compact ? (
        <IconButton
          icon="arrow-up"
          className="satrain-composer__send"
          label={label}
          disabled={empty || busy}
          onClick={() => void submit()}
        />
      ) : (
        <div className="satrain-composer__actions">
          {onCancel ? (
            <Button onClick={() => onCancel("button")}>{host.t.t("comment.cancel")}</Button>
          ) : null}
          <Button variant="primary" disabled={empty || busy} onClick={() => void submit()}>
            {label}
          </Button>
        </div>
      )}
    </EditorProvider>
  );
}
