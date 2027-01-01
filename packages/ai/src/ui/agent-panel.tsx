import type { JSONObject, Operation, SatrainEditor } from "@satrain/core";
import { Button, Content, Icon, type OverlayProps, Popover } from "@satrain/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  type AgentEvent,
  type AgentRun,
  type AgentRunOptions,
  type ReviewItem,
  runAgent,
} from "../agent.ts";
import { ensureAIMessages } from "../i18n/index.ts";
import { type AIKnowledge, knowledgeOf } from "../knowledge.ts";
import type { AIProvider } from "../protocol.ts";
import type { AgentTool } from "../tools.ts";
import { ActionIcon } from "./action-icon.tsx";
import { activityOf } from "./activity.ts";
import { AIField } from "./ai-field.tsx";
import { Surface } from "./ai-panel.tsx";
import { aiErrorText } from "./error-text.ts";
import { withGlow } from "./marks.ts";
import { quietPreview } from "./quiet-preview.ts";
import { useLeave } from "./use-leave.ts";

/** Props of {@link AgentPanel}. */
export interface AgentPanelProps extends AIKnowledge {
  readonly editor: SatrainEditor;
  readonly provider: AIProvider;
  readonly anchor: OverlayProps["anchor"];
  readonly autoApply?: boolean;
  readonly tools?: readonly AgentTool[];
  readonly beforeAI?: AgentRunOptions["beforeAI"];
  readonly confirm?: AgentRunOptions["confirm"];
  /** `false` while it is closed by a press beside it: what it holds is kept. */
  readonly open?: boolean;
  /** It was left with something in it that would be lost. */
  readonly onAway?: () => void;
  readonly onClose: () => void;
}

// module-state-ok: immutable empty snapshot (stable identity for useSyncExternalStore)
const NO_ITEMS = (): readonly ReviewItem[] => EMPTY_ITEMS;
// module-state-ok: immutable empty list
const EMPTY_ITEMS: readonly ReviewItem[] = [];
// module-state-ok: immutable empty list
const NO_TOOLS: readonly AgentTool[] = [];
/** What people ask first. */
const IDEAS = ["ai.ideaSummary", "ai.ideaTidy", "ai.ideaSpelling"] as const;
const NO_SUBSCRIBE = (): (() => void) => () => undefined;

const preview = (op: Operation): string => {
  const text =
    "markdown" in op && op.markdown ? op.markdown : "text" in op && op.text ? op.text : "";
  const short = text.length > 80 ? `${text.slice(0, 79)}…` : text;
  return short ? `${op.op}: ${short}` : op.op;
};

const MARK = /<!--id:[^>]*-->/g;

/** One proposed change as it would look: the new text, or the old text struck out. */
function Proposal({
  editor,
  op,
}: {
  readonly editor: SatrainEditor;
  readonly op: Operation;
}): React.JSX.Element {
  if (op.op === "delete_blocks") {
    const gone = editor.agent.serializeBlocks().filter((b) => op.ids.includes(b.id as never)); // as-ok: comparing ids
    if (gone.length > 0)
      return (
        <div className="satrain-ai-diff" dir="auto">
          <del>{gone.map((b) => b.markdown.replace(MARK, "")).join(" ")}</del>
        </div>
      );
  }
  if ("markdown" in op && op.markdown)
    return (
      <Content
        content={
          {
            type: "doc",
            content: [...quietPreview(editor, editor.agent.parseMarkdown(op.markdown))],
          } as JSONObject
        } // as-ok: parsed blocks
        preset="blocks"
        lang={editor.locale}
      />
    );
  return <span dir="auto">{preview(op)}</span>;
}

/**
 * The agent panel (`Mod-Shift-j`): a field for the goal, what the agent is doing step by step, and the changes it
 * proposes one under the other. Pending blocks are highlighted in the document (`data-flag-ai-pending`), the block being edited carries the agent's cursor
 * (`data-flag-ai-active`). Accepting applies the edits as one undo step.
 */
export function AgentPanel({
  editor,
  provider,
  anchor,
  autoApply = false,
  tools,
  beforeAI,
  confirm,
  open = true,
  onAway,
  onClose,
  ...rest
}: AgentPanelProps): React.JSX.Element {
  const [goal, setGoal] = useState("");
  /** What the run on screen was asked. */
  const [asked, setAsked] = useState("");
  const [run, setRun] = useState<AgentRun | null>(null);
  const [log, setLog] = useState<readonly AgentEvent[]>([]);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const activeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const t = editor.t;
  ensureAIMessages(t);
  // The panel can go without being closed (the page changed, the editor went): the agent goes with it.
  useLeave(() => run?.abort());
  const items = useSyncExternalStore(
    run?.review.subscribe ?? NO_SUBSCRIBE,
    run ? run.review.items : NO_ITEMS,
    NO_ITEMS,
  );

  useEffect(() => {
    editor.flags.set(
      "ai-pending",
      items.filter((i) => i.status === "pending").flatMap((i) => [...i.blockIds]),
    );
  }, [editor, items]);
  useEffect(
    () => () => {
      clearTimeout(activeTimer.current);
      editor.flags.clear("ai-pending");
      editor.flags.clear("ai-active");
    },
    [editor],
  );

  const start = (words = goal): void => {
    if (words.trim() === "" || running) return;
    setAsked(words.trim());
    setGoal("");
    setLog([]);
    setOutcome(null);
    setFailed(null);
    setRunning(true);
    const next = runAgent(editor, {
      goal: words.trim(),
      provider,
      autoApply,
      ...knowledgeOf(rest),
      ...(tools ? { tools } : {}),
      ...(beforeAI ? { beforeAI } : {}),
      ...(confirm ? { confirm } : {}),
      onEvent: (e) => {
        setLog((l) => [...l, e]);
        if (e.type === "tool_call") {
          const ids =
            (e.args as { id?: unknown; ids?: unknown; position?: Record<string, string> } | null) ??
            {};
          const touched = [
            typeof ids.id === "string" ? ids.id : null,
            ...(Array.isArray(ids.ids) ? ids.ids : []),
            ...Object.values(ids.position ?? {}),
          ].filter((x): x is string => typeof x === "string");
          if (touched.length > 0) {
            editor.flags.set("ai-active", touched);
            clearTimeout(activeTimer.current);
            activeTimer.current = setTimeout(() => editor.flags.clear("ai-active"), 1500);
          }
        }
      },
    });
    setRun(next);
    void next.done.then((r) => {
      setRunning(false);
      if (r.error) {
        setFailed(aiErrorText(editor, r.error));
        return;
      }
      setOutcome(
        r.finish === "done"
          ? t.t("ai.runDone")
          : r.finish === "aborted"
            ? t.t("ai.runStopped")
            : r.finish === "limit"
              ? t.t("ai.runLimit")
              : t.t("ai.runError"),
      );
    });
  };
  const close = (reason: "escape" | "outside" | "detached"): void => {
    run?.abort();
    onClose();
    if (reason !== "outside") editor.focus();
  };
  const pending = items.filter((i) => i.status === "pending");
  const steps = activityOf(editor, tools ?? NO_TOOLS, log);
  const accept = (id: string): void => {
    withGlow(editor, () => run?.review.accept(id));
  };
  const statusText = (i: ReviewItem): string =>
    i.status === "accepted"
      ? t.t("ai.applied")
      : i.status === "rejected"
        ? t.t("ai.rejected")
        : i.status === "failed"
          ? t.t("ai.failed")
          : "";
  return (
    <Popover
      open={open}
      anchor={anchor}
      label={t.t("ai.agent")}
      placement="bottom-end"
      offset={8}
      onDismiss={(reason) => {
        const asked = run !== null;
        // Left with a goal or a run in it, it is kept (EC-OVL-21); Esc stops a run.
        if (!onAway || (asked ? reason !== "outside" : goal.trim() === "")) return close(reason);
        onAway();
        if (reason !== "outside") editor.focus();
      }}
    >
      <Surface className="satrain-agent">
        <div className="satrain-ai-result__head">
          <span className="satrain-ai-spark" data-busy={running ? "" : undefined}>
            <ActionIcon id="agent" />
          </span>
          <span className="satrain-ai-result__title">{t.t("ai.agent")}</span>
        </div>
        {run ? (
          <div className="satrain-agent__talk">
            <p className="satrain-agent__asked" dir="auto">
              {asked}
            </p>
            {/* What the agent does next is written under the changes: it never moves the buttons on them. */}
            {items.length > 0 ? (
              <section aria-label={t.t("ai.review")}>
                <div className="satrain-agent__bar">
                  <h3 className="satrain-agent__h">{t.t("ai.review")}</h3>
                  {pending.length > 1 ? (
                    <>
                      <Button onClick={() => run.review.reject("all")}>
                        {t.t("ai.rejectAll")}
                      </Button>
                      <Button variant="primary" onClick={() => accept("all")}>
                        {t.t("ai.acceptAll")}
                      </Button>
                    </>
                  ) : null}
                </div>
                <ul className="satrain-agent__cards">
                  {items.map((i) => (
                    <li key={i.id} className="satrain-agent__card" data-status={i.status}>
                      {i.operations.map((op, n) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: the operations of a proposal never change
                        <Proposal key={n} editor={editor} op={op} />
                      ))}
                      {i.status === "pending" ? (
                        <span className="satrain-row">
                          <Button onClick={() => run.review.reject(i.id)}>
                            {t.t("ai.reject")}
                          </Button>
                          <Button variant="primary" onClick={() => accept(i.id)}>
                            {t.t("ai.accept")}
                          </Button>
                        </span>
                      ) : (
                        <span className="satrain-agent__state">
                          <Icon name={i.status === "accepted" ? "check" : "x"} />
                          {statusText(i)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {steps.length > 0 ? (
              <ol className="satrain-agent__log" aria-label={t.t("ai.log")}>
                {steps.map((s, i) => (
                  <li
                    key={s.id}
                    dir="auto"
                    data-failed={s.failed ? "" : undefined}
                    data-now={running && i === steps.length - 1 ? "" : undefined}
                  >
                    {s.text}
                  </li>
                ))}
              </ol>
            ) : null}
            <div role="status" aria-live="polite" className="satrain-agent__outcome">
              {running ? (steps.length === 0 ? t.t("ai.thinking") : "") : outcome}
            </div>
            {failed ? (
              <p role="alert" className="satrain-agent__fail">
                {failed}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="satrain-agent__hello">
            <p>{t.t("ai.agentHello")}</p>
            <div className="satrain-ai-chips">
              {IDEAS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="satrain-ai-chip"
                  onClick={() => start(t.t(key))}
                >
                  {t.t(key)}
                </button>
              ))}
            </div>
          </div>
        )}
        <AIField
          first
          label={t.t("ai.goalLabel")}
          placeholder={t.t(run ? "ai.agentNext" : "ai.agentPlaceholder")}
          value={goal}
          onChange={setGoal}
          onSend={() => start()}
          sendLabel={t.t("ai.start")}
          onStop={running ? () => run?.abort() : undefined}
          stopLabel={t.t("ai.stop")}
        />
      </Surface>
    </Popover>
  );
}
