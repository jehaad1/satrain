import type { SatrainEditor } from "@satrain/core";
import { Icon } from "@satrain/react";
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";
import type { AIAction } from "../actions.ts";
import { ActionIcon } from "./action-icon.tsx";
import { AIField } from "./ai-field.tsx";
import {
  type AskDraft,
  type AskGroup,
  type AskRow,
  actionLabel,
  looksFor,
  NO_DRAFT,
  optionLabel,
  paramLabel,
  promptAction,
  wants,
} from "./ask-rows.ts";

/** What an action is started with. */
export interface AskInput {
  readonly params: Record<string, string>;
  readonly prompt: string;
}

/** Props of {@link AIAsk}. */
export interface AIAskProps {
  readonly editor: SatrainEditor;
  /** The actions that make sense here. */
  readonly actions: readonly AIAction[];
  readonly draft: AskDraft;
  readonly onDraft: (draft: AskDraft) => void;
  readonly onRun: (action: AIAction, input: AskInput) => void;
  /** Rows under the actions: the agent, the suggestions switch. */
  readonly more?: readonly AskRow[];
}

/** Under which heading an action stands: by what happens to its answer. */
const GROUPS = [
  ["replace", "ai.groupChange"],
  ["insert", "ai.groupWrite"],
  ["panel", "ai.groupRead"],
] as const;

/**
 * One field for everything: type what you want and press Enter, or pick an action under it. The rows follow the words
 * ("sh" finds "Make shorter"), and an action that needs a tone or a language asks for it in the same place.
 */
export function AIAsk({
  editor,
  actions,
  draft,
  onDraft,
  onRun,
  more = [],
}: AIAskProps): React.JSX.Element {
  const t = editor.t;
  const id = useId();
  const [mark, setMark] = useState({ at: 0, of: "" });
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const { text, action } = draft;
  const typed = text.trim();
  const prompt = promptAction(actions);
  const need = wants(draft);

  const begin = (next: AIAction): void => {
    if (next.params?.length || next.freePrompt) onDraft({ text: "", action: next, params: {} });
    else onRun(next, { params: {}, prompt: "" });
  };
  const pick = (name: string, value: string): void => {
    const now = { text: "", action, params: { ...draft.params, [name]: value } };
    if (action && !wants(now) && !action.freePrompt)
      onRun(action, { params: now.params, prompt: "" });
    else onDraft(now);
  };
  const send = (): void => {
    if (typed === "") return;
    if (need?.free) pick(need.name, typed);
    else if (action?.freePrompt && !need)
      onRun(action, { params: { ...draft.params }, prompt: typed });
    else if (!action && prompt) onRun(prompt, { params: {}, prompt: typed });
  };

  const groups = ((): readonly AskGroup[] => {
    if (need) {
      const rows = (need.options ?? [])
        .map((value): AskRow & { value: string } => ({
          id: `value-${value}`,
          value,
          label: optionLabel(editor, need, value),
          run: () => pick(need.name, value),
        }))
        .filter((row) => typed === "" || looksFor(typed, row.label, row.value));
      const own: AskRow[] =
        need.free && typed !== "" && !rows.some((r) => r.label === typed || r.value === typed)
          ? [{ id: "own", label: t.t("ai.useOption", { text: typed }), run: send }]
          : [];
      return [{ id: "values", label: paramLabel(editor, need), rows: [...rows, ...own] }];
    }
    if (action) return [];
    const rowOf = (a: AIAction): AskRow => ({
      id: a.id,
      label: actionLabel(editor, a),
      icon: a.id,
      deeper: Boolean(a.params?.length || a.freePrompt),
      run: () => begin(a),
    });
    const offered = actions.filter((a) => a !== prompt && !(prompt && a.id === "ask"));
    if (typed !== "") {
      const rows = [
        ...offered.filter((a) => looksFor(typed, actionLabel(editor, a), a.label)).map(rowOf),
        ...more.filter((row) => looksFor(typed, row.label)),
      ];
      const own: AskRow[] =
        prompt && rows.length > 0
          ? [{ id: "own", icon: "ask", label: t.t("ai.askRow", { text: typed }), run: send }]
          : [];
      return [{ id: "found", label: null, rows: [...rows, ...own] }];
    }
    const of = GROUPS.map(([output, key]) => ({
      id: output,
      label: t.t(key),
      rows: offered.filter((a) => a.output === output).map(rowOf),
    }));
    return [
      ...of,
      { id: "more", label: of.some((g) => g.rows.length) ? t.t("ai.groupMore") : null, rows: more },
    ];
  })().filter((g) => g.rows.length > 0);

  const rows = groups.flatMap((g) => g.rows);
  // Other rows begin again at the first of them.
  const of = `${action?.id ?? ""}/${need?.name ?? ""}/${typed}`;
  const at = mark.of === of ? Math.min(mark.at, rows.length - 1) : 0;
  const go = (to: number): void => setMark({ at: (to + rows.length) % (rows.length || 1), of });
  const rowId = (row: AskRow | undefined): string | undefined =>
    row ? `${id}-${row.id}` : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: when another row is marked
  useLayoutEffect(() => {
    const row = box.current?.querySelector('[aria-selected="true"]');
    row?.scrollIntoView?.({ block: "nearest" });
  }, [at, of]);

  const back = (): void => {
    onDraft(NO_DRAFT);
    field.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    const row = rows[at];
    const rtl =
      getComputedStyle(e.currentTarget.closest("[dir]") ?? e.currentTarget).direction === "rtl";
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Enter" && !e.shiftKey && row) row.run();
    else if (e.key === "Backspace" && text === "" && action) back();
    else if (text === "" && e.key === (rtl ? "ArrowLeft" : "ArrowRight") && row?.deeper) row.run();
    else if (text === "" && e.key === (rtl ? "ArrowRight" : "ArrowLeft") && action) back();
    else return;
    e.preventDefault();
  };

  const placeholder = need
    ? paramLabel(editor, need)
    : action
      ? t.t("ai.promptPlaceholder")
      : !prompt
        ? t.t("ai.askSearch")
        : prompt.output === "replace"
          ? t.t("ai.askSelection")
          : t.t("ai.askPlaceholder");
  return (
    <div className="satrain-ai-ask">
      <AIField
        first
        fieldRef={field}
        label={action ? `${actionLabel(editor, action)}: ${placeholder}` : t.t("ai.promptLabel")}
        placeholder={placeholder}
        value={text}
        onChange={(value) => onDraft({ ...draft, text: value })}
        onSend={send}
        sendLabel={t.t("ai.send")}
        onKeyDown={onKeyDown}
        list={{ id, active: rowId(rows[at]) }}
        lead={
          action ? (
            <button
              type="button"
              className="satrain-ai-step"
              aria-label={t.t("ai.back")}
              onClick={back}
            >
              <Icon name="chevron-left" mirror />
              <span>{actionLabel(editor, action)}</span>
            </button>
          ) : undefined
        }
      />
      {rows.length > 0 ? (
        <div
          ref={box}
          id={id}
          key={`${action?.id ?? ""}/${need?.name ?? ""}`}
          className="satrain-ai-rows"
          role="listbox"
          aria-label={need ? paramLabel(editor, need) : t.t("ai.menuLabel")}
          tabIndex={-1}
          // A press on a row leaves the focus in the field.
          onMouseDown={(e) => e.preventDefault()}
        >
          {groups.map((group) => (
            // biome-ignore lint/a11y/useSemanticElements: a group of options inside a listbox, not of form fields
            <div key={group.id} role="group" aria-label={group.label ?? t.t("ai.menuLabel")}>
              {group.label && !need ? (
                <div className="satrain-menu-heading" role="presentation">
                  {group.label}
                </div>
              ) : null}
              {group.rows.map((row) => {
                const i = rows.indexOf(row);
                return (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the field has the keys
                  <div
                    key={row.id}
                    id={rowId(row)}
                    role="option"
                    tabIndex={-1}
                    aria-selected={i === at}
                    aria-checked={row.checked}
                    className="satrain-menu-item"
                    data-highlighted={i === at}
                    onMouseMove={() => i !== at && go(i)}
                    onClick={row.run}
                  >
                    {row.icon ? <ActionIcon id={row.icon} /> : null}
                    <span className="satrain-menu-label" dir="auto">
                      {row.label}
                    </span>
                    {row.hint ? (
                      <span className="satrain-menu-hint" dir="ltr">
                        {row.hint}
                      </span>
                    ) : null}
                    {row.checked ? <Icon name="check" /> : null}
                    {row.deeper ? <Icon name="chevron-right" mirror /> : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : !prompt && !action ? (
        <p className="satrain-ai-none">{t.t("ai.noActions")}</p>
      ) : null}
    </div>
  );
}
