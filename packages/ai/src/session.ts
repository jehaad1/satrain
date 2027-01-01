import {
  type BlockInput,
  createStore,
  diffText,
  err,
  type JSONObject,
  ok,
  type Result,
  type SatrainEditor,
  SatrainError,
  type Store,
  type TextOp,
} from "@satrain/core";
import { type AIAction, defaultActions } from "./actions.ts";
import { cleanAnswer } from "./clean-answer.ts";
import { type BeforeAI, gateAI } from "./gate.ts";
import { type AIKnowledge, knowledgeOf } from "./knowledge.ts";
import { type FollowUp, type MenuRequest, menuMessages } from "./menu-request.ts";
import { type AIProvider, type FinishReason, untilAborted } from "./protocol.ts";
import { createMarkdownPreview, type PreviewState } from "./stream-markdown.ts";
import { readStructured } from "./structured.ts";
import { aiTarget, withoutTokens, wordsOf } from "./target.ts";

/** Everything a UI needs to render one AI request. */
export interface AISessionState {
  readonly status: "streaming" | "done" | "error" | "aborted" | "committed" | "discarded";
  /** The answer so far as Markdown, freed of what models add around it (a fence, a greeting, HTML). */
  readonly text: string;
  /** What an action with a `schema` answered with, checked; `null` for all others and until it is there. */
  readonly value: unknown;
  /** Block preview of `text` (auto-closed while streaming). */
  readonly preview: PreviewState;
  /** Word diff selection → result (replace actions only; recomputed when streaming ends). */
  readonly diff: readonly TextOp[] | null;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly retryAfterMs?: number;
  } | null;
  readonly action: {
    readonly id: string;
    readonly label: string;
    readonly output: AIAction["output"];
  };
  readonly usage: { readonly promptTokens: number; readonly completionTokens: number } | null;
}

/** One running or finished AI request (the preview-then-commit flow). */
export interface AISession {
  readonly state: Store<AISessionState>;
  abort(): void;
  /** Run the same request again (new stream, same target). After a {@link refine} it is that wish that runs again. */
  regenerate(): void;
  /**
   * Ask for a change of the answer ("shorter", "in French"): the model sees what it wrote and the wish, and the new
   * answer takes the place of the old one. Nothing happens while there is no answer yet.
   *
   * @since 0.1.0
   */
  refine(wish: string): void;
  /** Write the result into the document as ONE undo step. `replace` swaps the selection; `insert` goes below the caret block. */
  commit(mode?: "replace" | "insert"): Result<true>;
  /** Drop the result without touching the document. */
  discard(): void;
  /** Resolves when the stream ended (done / error / aborted). */
  readonly settled: Promise<void>;
}

/** Options of {@link createAIController}. */
export interface AIControllerOptions extends AIKnowledge {
  readonly provider: AIProvider;
  readonly actions?: readonly AIAction[];
  readonly beforeAI?: BeforeAI;
  readonly budgetTokens?: number;
  readonly newId?: () => string;
}

/** Input of {@link AIController.start}. */
export interface StartInput {
  readonly params?: Readonly<Record<string, string>>;
  readonly prompt?: string;
}

/** The AI menu's engine. */
export interface AIController {
  /** Actions that make sense for the current selection (a range ⇒ selection actions; a caret ⇒ page actions). */
  available(): readonly AIAction[];
  start(actionId: string, input?: StartInput): AISession;
}

/** Ends that are not the end of the answer. */
const CUT_SHORT: readonly FinishReason[] = ["length", "content_filter"];
const EMPTY: PreviewState = { text: "", blocks: [], stable: 0 };

/** Blocks that are added are new ones, also when they are a copy of a picture of the page. */
const fresh = (blocks: readonly JSONObject[]): BlockInput[] =>
  blocks.map((block) => {
    const { id: _, ...attrs } = (block["attrs"] ?? {}) as JSONObject; // as-ok: attributes are JSON
    return { ...block, type: String(block["type"]), attrs } as BlockInput; // as-ok: a block of the parser
  });

/**
 * Create the controller behind the AI menu. A request never writes to the document while streaming: it fills a
 * session (text, block preview, diff) the user can accept, regenerate or discard. Accepting is one transaction
 * attributed to the agent. The selection is captured at start and followed while others write around it; if the text
 * under it changed meanwhile, `replace` is refused (`E_CONFLICT`) instead of overwriting someone else's edit. An
 * answer that was cut short ends as an error: its text can be inserted or copied, but not put in the selection's place.
 */
export function createAIController(
  editor: SatrainEditor,
  options: AIControllerOptions,
): AIController {
  const actions = options.actions ?? defaultActions;
  const newId = options.newId ?? ((): string => Math.random().toString(36).slice(2, 10));
  return {
    available() {
      const sel = editor.isMounted ? editor.selection.range() : { empty: true, blank: true };
      return actions.filter((a) =>
        a.scope === "any" ? true : a.scope === "selection" ? !sel.empty && !sel.blank : sel.empty,
      );
    },
    start(actionId, input = {}) {
      const action = actions.find((a) => a.id === actionId);
      const state = createStore<AISessionState>({
        status: "streaming",
        text: "",
        value: null,
        preview: EMPTY,
        diff: null,
        error: null,
        action: {
          id: actionId,
          label: action?.label ?? actionId,
          output: action?.output ?? "panel",
        },
        usage: null,
      });
      const patch = (p: Partial<AISessionState>): void =>
        state.set({ ...state.getSnapshot(), ...p });
      let controller = new AbortController();
      let settled: Promise<void> = Promise.resolve();
      if (!action) {
        patch({
          status: "error",
          error: { code: "E_NOT_FOUND", message: `Unknown AI action "${actionId}".` },
        });
        return {
          state,
          abort() {},
          regenerate() {},
          refine() {},
          commit: () => err(new SatrainError("E_NOT_FOUND", "Unknown action.")),
          discard() {},
          settled,
        };
      }

      // Capture the target now: the user may move the caret while the model writes.
      const { target, place } = aiTarget(editor);
      const { read, kept, replaceable } = target;
      let selectedText = target.text;
      // Nothing to take the place of: the answer goes next to it.
      const output = action.output === "replace" && !replaceable ? "insert" : action.output;
      patch({
        action: { id: action.id, label: action.label, output: read ? output : action.output },
      });
      const end = editor.selection.range().to;
      const blocks = editor.agent.serializeBlocks();
      const caretBlock =
        blocks.find((b) => end >= b.from && end <= b.to) ?? blocks[blocks.length - 1];
      const blockId = caretBlock?.id ?? null;
      const code = read?.shape === "code" && output === "replace";
      const parse = (markdown: string): readonly JSONObject[] =>
        code
          ? [
              {
                type: "codeBlock",
                attrs: { language: target.language },
                content: markdown ? [{ type: "text", text: markdown }] : [],
              },
            ]
          : editor.agent.parseMarkdown(markdown, { kept });
      let preview = createMarkdownPreview({ parse });
      const request: MenuRequest = {
        editor,
        action,
        output,
        target,
        params: input.params ?? {},
        prompt: input.prompt ?? "",
        knowledge: knowledgeOf(options),
        ...(options.budgetTokens ? { budgetTokens: options.budgetTokens } : {}),
      };

      /** What the model wrote, word for word: a wish is about this. */
      let raw = "";
      /** The answer that is written into the page; mentions and pictures are still tokens in it. */
      let answer = "";
      /** What was asked after the first answer, with the answer it was about. */
      let wishes: readonly FollowUp[] = [];

      const run = async (signal: AbortSignal): Promise<void> => {
        // Only the run on screen may write: one that was stopped or replaced has nothing more to say.
        const show = (p: Partial<AISessionState>): void => {
          if (!signal.aborted) patch(p);
        };
        const refuse = (e: SatrainError): void => {
          const wait = e.details?.["retryAfterMs"];
          show({
            status: "error",
            error: {
              code: e.code,
              message: e.message,
              ...(typeof wait === "number" ? { retryAfterMs: wait } : {}),
            },
          });
        };
        const veto = await gateAI(editor, { feature: "menu", action: action.id }, options.beforeAI);
        if (veto) refuse(veto);
        if (veto || signal.aborted) return; // stopped while the host was deciding: nothing leaves the editor
        /** Show the answer as it will be; what is already drawn is only drawn again when its beginning changed. */
        const write = (text: string): void => {
          if (text === answer) return;
          if (!text.startsWith(answer)) {
            preview = createMarkdownPreview({ parse });
            answer = "";
          }
          const state = preview.push(text.slice(answer.length));
          answer = text;
          show({ text: withoutTokens(text), preview: state });
        };
        const clean = (done: boolean): string =>
          cleanAnswer(raw, { done, original: target.markdown, code });

        /** One question to the model. `false`: it failed, was stopped or was cut short, and that has been said. */
        const ask = async (followUps: readonly FollowUp[]): Promise<boolean> => {
          const messages = await menuMessages(request, followUps);
          if (signal.aborted) return false;
          raw = "";
          const stream = options.provider.stream(
            {
              requestId: `menu-${newId()}`,
              feature: "menu",
              messages,
              ...(action.temperature !== undefined ? { temperature: action.temperature } : {}),
              ...(action.schema
                ? { responseFormat: { type: "json_schema" as const, schema: action.schema } }
                : {}),
            },
            { signal },
          );
          for await (const e of untilAborted(stream, signal)) {
            if (signal.aborted) return false;
            if (e.type === "text") {
              raw += e.delta;
              if (!action.schema) write(clean(false));
            } else if (e.type === "usage")
              show({
                usage: { promptTokens: e.promptTokens, completionTokens: e.completionTokens },
              });
            else if (e.type === "error") {
              refuse(e.error);
              return false;
            } else if (e.type === "finish" && e.reason === "aborted") {
              show({ status: "aborted" });
              return false;
            } else if (e.type === "finish" && CUT_SHORT.includes(e.reason)) {
              // Half an answer must not pass for a whole one: replacing the selection with it would lose text.
              refuse(
                new SatrainError("E_AI_BAD_OUTPUT", `The answer was cut short (${e.reason}).`),
              );
              return false;
            }
          }
          return !signal.aborted;
        };

        if (!(await ask(wishes))) return;
        if (action.schema) {
          let result = readStructured(raw, action.schema);
          if (!result.ok) {
            const problems = result.problems.slice(0, 5).join("; ");
            const say = `That does not fit the schema: ${problems}. Answer again with ONLY the corrected JSON.`;
            if (!(await ask([...wishes, { about: raw, say }]))) return;
            result = readStructured(raw, action.schema);
          }
          if (!result.ok) {
            refuse(
              new SatrainError(
                "E_AI_BAD_OUTPUT",
                `The answer does not fit the schema: ${result.problems[0] ?? "not JSON"}.`,
              ),
            );
            return;
          }
          show({ value: result.value });
          write(
            action.toMarkdown?.(result.value) ??
              `\`\`\`json\n${JSON.stringify(result.value, null, 2)}\n\`\`\``,
          );
        } else write(clean(true));
        const diff =
          output === "replace" && read && !code
            ? diffText(wordsOf(parse(target.markdown)), wordsOf(parse(answer)))
            : null;
        show({ status: "done", diff });
      };
      const launch = (): void => {
        controller = new AbortController();
        const { signal } = controller;
        let end: () => void = () => undefined;
        settled = new Promise<void>((r) => {
          end = r;
        });
        // Stopping counts at once, even when the host or the provider takes its time to notice.
        signal.addEventListener("abort", end, { once: true });
        run(signal)
          .catch((e: unknown) => {
            if (!signal.aborted)
              patch({
                status: "error",
                error: { code: "E_AI_FAILED", message: e instanceof Error ? e.message : String(e) },
              });
          })
          .finally(end);
      };
      const stop = (): void => {
        controller.abort();
        if (state.getSnapshot().status === "streaming") patch({ status: "aborted" });
      };
      const again = (): void => {
        controller.abort();
        // What stands there now is what is worked on: after a conflict, trying again would only repeat it.
        const now = selectedText ? place.read() : null;
        if (now) selectedText = now;
        preview = createMarkdownPreview({ parse });
        answer = "";
        patch({
          status: "streaming",
          text: "",
          value: null,
          preview: EMPTY,
          diff: null,
          error: null,
          usage: null,
        });
        launch();
      };
      launch();

      return {
        state,
        get settled() {
          return settled;
        },
        abort: stop,
        regenerate: again,
        refine(wish) {
          const about = raw.trim();
          if (answer.trim() === "" || wish.trim() === "") return;
          const say = `Change your answer: ${wish.trim()}\nThe same rules hold: reply with only the new answer.`;
          wishes = [...wishes, { about, say }];
          again();
        },
        commit(mode) {
          const s = state.getSnapshot();
          const how = mode ?? (output === "replace" && read ? "replace" : "insert");
          // What came before a failure is worth keeping, but only next to the text, never in its place.
          const ready =
            s.status === "done" ||
            s.status === "aborted" ||
            (s.status === "error" && how === "insert");
          if (!ready)
            return err(new SatrainError("E_INVALID_ARGUMENT", "There is nothing to commit yet."));
          const text = code ? answer.replace(/\s+$/, "") : answer.trim();
          if (text === "")
            return err(new SatrainError("E_INVALID_ARGUMENT", "The result is empty."));
          if (s.value !== null && action.toOperations) {
            const operations = action.toOperations(s.value, { editor, blockId });
            const report = editor.agent.applyOperations(operations);
            if (!report.committed)
              return err(
                new SatrainError(
                  "E_POLICY",
                  report.errors[0]?.message ?? "The change was refused.",
                ),
              );
          } else if (how === "replace") {
            const at = replaceable && selectedText ? place.find(selectedText) : null;
            if (!at)
              return err(
                new SatrainError(
                  "E_CONFLICT",
                  "The text changed while the AI was writing. Regenerate to continue.",
                ),
              );
            const report = editor.agent.replaceRange(at, text, { kept });
            if (!report.committed)
              return err(
                new SatrainError(
                  "E_POLICY",
                  report.errors[0]?.message ?? "The change was refused.",
                ),
              );
          } else {
            const exists = blockId ? editor.agent.blockHash(blockId as never) : null; // as-ok: ids are validated block ids
            if (!blockId || exists === null)
              return err(
                new SatrainError("E_CONFLICT", "The place for the text no longer exists."),
              );
            const report = editor.agent.applyOperations([
              {
                op: "insert_blocks",
                position: { after: blockId as never },
                blocks: fresh(parse(text)),
              },
            ]); // as-ok: validated id
            if (!report.committed)
              return err(
                new SatrainError(
                  "E_POLICY",
                  report.errors[0]?.message ?? "The change was refused.",
                ),
              );
          }
          // The person goes on writing after the new words; selected, they would open the toolbar over the line above.
          if (how === "replace") editor.selection.set(editor.selection.range().to);
          place.release();
          patch({ status: "committed" });
          return ok(true);
        },
        discard() {
          controller.abort();
          place.release();
          patch({ status: "discarded" });
        },
      };
    },
  };
}
