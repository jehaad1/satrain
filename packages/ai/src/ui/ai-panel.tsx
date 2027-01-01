import type { SatrainEditor } from "@satrain/core";
import { holdSelection, type OverlayProps, Popover } from "@satrain/react";
import { type KeyboardEvent, useEffect, useState } from "react";
import type { AIAction } from "../actions.ts";
import { ensureAIMessages } from "../i18n/index.ts";
import type { AISession } from "../session.ts";
import { AIAsk, type AskInput } from "./ai-ask.tsx";
import { AIResult } from "./ai-result.tsx";
import { type AskRow, actionLabel, NO_DRAFT, optionLabel } from "./ask-rows.ts";
import { useEasedHeight } from "./use-eased-height.ts";

/** Props of {@link AIPanel}. */
export interface AIPanelProps {
  readonly editor: SatrainEditor;
  readonly anchor: OverlayProps["anchor"];
  /** The actions to offer (see `AIController.available`). */
  readonly actions: readonly AIAction[];
  /** The request that runs or has an answer; without one the panel asks what to do. */
  readonly session: AISession | null;
  readonly onRun: (action: AIAction, input: AskInput) => void;
  /** Rows under the actions. */
  readonly more?: readonly AskRow[];
  /** `false` while it is closed by a press beside it: what it holds is kept. */
  readonly open?: boolean;
  /** It was left with something in it that would be lost. */
  readonly onAway?: () => void;
  readonly onClose: () => void;
}

/**
 * The AI at the words: one surface that asks what to do, shows the answer while it is written, and takes the next wish
 * about it. Nothing is written to the document until the person chooses.
 */
export function AIPanel({
  editor,
  anchor,
  actions,
  session,
  onRun,
  more,
  open = true,
  onAway,
  onClose,
}: AIPanelProps): React.JSX.Element {
  ensureAIMessages(editor.t);
  const [draft, setDraft] = useState(NO_DRAFT);
  const [wish, setWish] = useState("");
  const [title, setTitle] = useState("");
  const t = editor.t;
  // The words it is about stay marked: the browser's own selection goes into the field.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once each time it opens somewhere
  useEffect(() => {
    if (!open || !editor.isMounted) return;
    const range = editor.selection.range();
    return range.empty ? undefined : holdSelection(editor, [range]);
  }, [editor, open, anchor]);
  const run = (action: AIAction, input: AskInput): void => {
    const values = (action.params ?? []).map((p) =>
      optionLabel(editor, p, input.params[p.name] ?? ""),
    );
    setTitle(input.prompt || [actionLabel(editor, action), ...values].join(" · "));
    onRun(action, input);
  };
  const close = (): void => {
    session?.discard();
    onClose();
    editor.focus();
  };
  return (
    <Popover
      open={open}
      anchor={anchor}
      label={t.t("ai.menu")}
      placement="bottom-start"
      offset={8}
      onDismiss={(reason) => {
        if (session) {
          // A press in the text is not an answer: what was written is kept. Esc says no to it.
          if (reason === "outside" && onAway) onAway();
          else close();
          return;
        }
        if (reason === "escape" && draft.action) return setDraft(NO_DRAFT);
        // What was typed is kept, by Esc too (EC-OVL-21).
        if (draft.text.trim() !== "" && onAway) onAway();
        else onClose();
        if (reason !== "outside") editor.focus();
      }}
    >
      <Surface>
        {session ? (
          <AIResult
            editor={editor}
            session={session}
            title={title}
            wish={wish}
            onWish={setWish}
            onClose={onClose}
          />
        ) : (
          <AIAsk
            editor={editor}
            actions={actions}
            draft={draft}
            onDraft={setDraft}
            onRun={run}
            {...(more ? { more } : {})}
          />
        )}
      </Surface>
    </Popover>
  );
}

/** The box of an AI panel: it goes to each new height softly, and what is typed on a button goes to its field. */
export function Surface({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  const { outer, inner } = useEasedHeight();
  const toField = (e: KeyboardEvent<HTMLDivElement>): void => {
    // Enter still held from the question would press the answer's button as soon as it is there.
    if (e.key === "Enter" && e.repeat && (e.target as Element).closest("button"))
      e.preventDefault(); // as-ok: a key goes to an element
    if (e.key.length !== 1 || e.key === " " || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as Element).closest("textarea, input, [role=menu]")) return; // as-ok: a key goes to an element
    // The letter lands in the field that has the focus by the time it is written.
    e.currentTarget.querySelector("textarea")?.focus();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: passes keys on to the field inside
    <div
      ref={outer}
      className={["satrain-ai", className].filter(Boolean).join(" ")}
      onKeyDown={toField}
    >
      <div ref={inner} className="satrain-ai__in">
        {children}
      </div>
    </div>
  );
}
