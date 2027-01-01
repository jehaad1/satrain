import type { SatrainEditor, TextOp } from "@satrain/core";
import { Button, Icon, IconButton, Menu } from "@satrain/react";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AISession, AISessionState } from "../session.ts";
import { AIAnswer } from "./ai-answer.tsx";
import { AIField } from "./ai-field.tsx";
import { aiErrorText, secondsText } from "./error-text.ts";
import { useWorking, withGlow } from "./marks.ts";
import { quietPreview } from "./quiet-preview.ts";
import { readableDiff } from "./readable-diff.ts";

/**
 * Diff runs with a stable key (their offset in the result), not their list index. `apart`: the old words and the new
 * ones that take their place touch each other, and would read as one word.
 */
function diffRuns(ops: readonly TextOp[]): { key: string; op: TextOp; apart: boolean }[] {
  let at = 0;
  return ops.map((op, i) => {
    const key = `${op.op}@${at}`;
    at += op.text.length;
    const before = ops[i - 1];
    const swap = before !== undefined && before.op !== "equal" && op.op !== "equal";
    return { key, op, apart: swap && !/\s$/.test(before.text) && !/^\s/.test(op.text) };
  });
}

/** What is left of the time the server asked to wait, counted down once a second (0 = go ahead). */
function useWait(error: AISessionState["error"]): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const until = Date.now() + (error?.retryAfterMs ?? 0);
    const tick = (): void => setLeft(Math.max(0, until - Date.now()));
    tick();
    if (!error?.retryAfterMs) return;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [error]);
  return left;
}

/** Wishes that are one press away. */
const QUICK = ["ai.followShorter", "ai.followLonger", "ai.followSimpler"] as const;
/** The same for the model: it reads English best, whatever the reader reads. */
// module-state-ok: immutable lookup, never mutated
const QUICK_WISH = {
  "ai.followShorter": "Make it shorter.",
  "ai.followLonger": "Make it longer, with more detail.",
  "ai.followSimpler": "Use simpler words and shorter sentences.",
} as const;

/** Props of {@link AIResult}. */
export interface AIResultProps {
  readonly editor: SatrainEditor;
  readonly session: AISession;
  /** What was asked, in the reader's words. */
  readonly title: string;
  /** The next wish, as far as it is typed. */
  readonly wish: string;
  readonly onWish: (wish: string) => void;
  readonly onClose: () => void;
}

/**
 * The answer: streamed as the blocks it will be (or a word diff for rewrites), what to do with it, and a field for the
 * next wish about it.
 */
export function AIResult({
  editor,
  session,
  title,
  wish,
  onWish,
  onClose,
}: AIResultProps): React.JSX.Element {
  const state = useSyncExternalStore(
    session.state.subscribe,
    session.state.getSnapshot,
    session.state.getSnapshot,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [menu, setMenu] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const t = editor.t;
  const streaming = state.status === "streaming";
  const now = useMemo(
    () => quietPreview(editor, state.preview.blocks),
    [editor, state.preview.blocks],
  );
  // While a new answer is on its way the old one stays, pale, until the first word: nothing closes and opens again.
  const kept = useRef(now);
  const waiting = streaming && now.length === 0;
  if (now.length > 0) kept.current = now;
  const blocks = waiting ? kept.current : now;
  const [range] = useState(() => (editor.isMounted ? editor.selection.range() : null));
  useWorking(editor, streaming && state.action.output === "replace", range);
  const wait = useWait(state.error);
  // Refused by the host's own rules: asking again gets the same answer.
  const canRetry = state.status === "error" && state.error?.code !== "E_POLICY";
  /** What came before it failed is not thrown away: it can be copied, or put next to the text. */
  const partial = state.status === "error" && state.text.trim() !== "";
  const canCommit = state.status === "done" || state.status === "aborted";
  const replace = state.action.output === "replace" && state.diff !== null;
  const changes = readableDiff(state.diff ?? []);
  // Words that are new from the first to the last: the old ones are marked in the page already.
  const changed =
    changes.length === 2 && changes[0]?.op === "delete" && changes[1]?.op === "insert"
      ? [{ op: "equal" as const, text: changes[1].text }]
      : changes;
  // Words can be compared inside one block; a new list or heading is shown as what it is.
  const oneLine = blocks.length === 1 && /^(paragraph|heading)$/.test(String(blocks[0]?.["type"]));
  const diffed = replace && oneLine && !streaming && changed.some((c) => c.op !== "equal");
  const commit = (mode: "replace" | "insert"): void => {
    const result = withGlow(editor, () => session.commit(mode));
    if (result.ok) {
      onClose();
      editor.focus();
    } else setProblem(aiErrorText(editor, { code: result.error.code }));
  };
  const closeMenu = (): void => {
    setMenu(false);
    more.current?.focus();
  };
  const copy = (): void => {
    void navigator.clipboard?.writeText(state.text).then(
      () => setCopied(true),
      () => undefined,
    );
  };
  const fresh = (): void => {
    setProblem(null);
    setCopied(false);
  };
  const again = (): void => {
    if (wait > 0) return;
    fresh();
    session.regenerate();
  };
  const box = useRef<HTMLDivElement>(null);
  const refine = (words: string): void => {
    fresh();
    onWish("");
    session.refine(words);
    box.current?.focus({ preventScroll: true });
  };
  const close = (): void => {
    session.discard();
    onClose();
    editor.focus();
  };
  const failed = state.status === "error";
  // While it writes nobody is asked anything: Enter does nothing. Then the keyboard is on the answer most people give,
  // unless the person has gone somewhere else meanwhile.
  const { status } = state;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the panel turns from the question to the answer
  useEffect(() => box.current?.focus({ preventScroll: true }), [session]);
  useEffect(() => {
    const el = box.current;
    if (!el || status === "streaming") return;
    const root = el.getRootNode() as Document | ShadowRoot; // as-ok: it is in the page
    const at = root.activeElement;
    if (at === el || !at || at === el.ownerDocument.body)
      el.querySelector<HTMLElement>("[data-answer]")?.focus({ preventScroll: true });
  }, [status]);
  const main = failed ? null : state.action.output === "panel" ? null : state.action.output;
  const rest = [
    ...((canCommit && main !== "insert") || partial
      ? [{ id: "insert", label: t.t("ai.insertBelow"), icon: <Icon name="plus" /> }]
      : []),
    ...((canCommit && state.text) || partial
      ? [{ id: "copy", label: t.t("ai.copy"), icon: <Icon name="copy" /> }]
      : []),
  ];
  return (
    <div
      ref={box}
      className="satrain-ai-result"
      data-status={state.status}
      tabIndex={-1}
      data-first=""
    >
      <div className="satrain-ai-result__head">
        <span className="satrain-ai-spark" data-busy={streaming ? "" : undefined}>
          <Icon name="sparkles" />
        </span>
        <span className="satrain-ai-result__title" dir="auto">
          {title || t.t("ai.menu")}
        </span>
        <span className="satrain-ai-result__status" role="status" aria-live="polite">
          {streaming ? t.t(waiting ? "ai.thinking" : "ai.working") : copied ? t.t("ai.copied") : ""}
        </span>
      </div>
      {[state.error && aiErrorText(editor, { code: state.error.code }), problem].map((words) =>
        words ? (
          <p key={words} role="alert" className="satrain-ai-result__error">
            {words}
          </p>
        ) : null,
      )}
      {diffed || blocks.length > 0 ? (
        <div
          className="satrain-ai-result__body"
          dir="auto"
          data-old={waiting ? "" : undefined}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: an answer that scrolls must be reachable with the keys (axe)
          tabIndex={0}
        >
          {diffed ? (
            <p className="satrain-ai-diff">
              {diffRuns(changed).map(({ key, op, apart }) => (
                <Fragment key={key}>
                  {apart ? " " : null}
                  {op.op === "equal" ? (
                    op.text
                  ) : op.op === "insert" ? (
                    <ins>{op.text}</ins>
                  ) : (
                    <del>{op.text}</del>
                  )}
                </Fragment>
              ))}
            </p>
          ) : (
            <AIAnswer editor={editor} blocks={blocks} live={streaming && !waiting} />
          )}
        </div>
      ) : streaming ? (
        <div className="satrain-ai-wait" aria-hidden="true">
          <span />
          <span />
        </div>
      ) : null}
      {streaming ? null : (
        <div className="satrain-ai-result__actions">
          {canCommit ? (
            <IconButton icon="refresh" label={t.t("ai.regenerate")} onClick={again} />
          ) : null}
          {rest.length > 0 ? (
            <IconButton
              ref={more}
              icon="more"
              label={t.t("ai.more")}
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            />
          ) : null}
          <span className="satrain-ai-result__gap" />
          {state.action.output === "panel" && canCommit ? (
            <Button data-answer="" onClick={close}>
              {t.t("common.confirm")}
            </Button>
          ) : (
            <Button onClick={close}>{t.t("ai.discard")}</Button>
          )}
          {canRetry ? (
            <Button data-answer="" aria-disabled={wait > 0} onClick={again}>
              {t.t("ai.retry")}
              {wait > 0 ? <bdi> {secondsText(editor, wait)}</bdi> : null}
            </Button>
          ) : null}
          {canCommit && main ? (
            <Button data-answer="" variant="primary" onClick={() => commit(main)}>
              {main === "replace" ? t.t("ai.replace") : t.t("ai.insertBelow")}
            </Button>
          ) : null}
        </div>
      )}
      {streaming || canCommit ? (
        <div className="satrain-ai-follow">
          {canCommit && main && wish === "" ? (
            <div className="satrain-ai-chips">
              {QUICK.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="satrain-ai-chip"
                  onClick={() => refine(QUICK_WISH[key])}
                >
                  {t.t(key)}
                </button>
              ))}
            </div>
          ) : null}
          <AIField
            label={t.t("ai.follow")}
            placeholder={t.t("ai.follow")}
            value={wish}
            onChange={onWish}
            onSend={() => refine(wish)}
            sendLabel={t.t("ai.send")}
            onStop={streaming ? () => session.abort() : undefined}
            stopLabel={t.t("ai.stop")}
          />
        </div>
      ) : null}
      <Menu
        open={menu}
        anchor={more.current}
        label={t.t("ai.more")}
        itemRole="menuitem"
        placement="top-start"
        offset={4}
        items={rest}
        onDismiss={(reason) => (reason === "outside" ? setMenu(false) : closeMenu())}
        onSelect={(id) => {
          closeMenu();
          if (id === "copy") copy();
          else commit("insert");
        }}
      />
    </div>
  );
}
