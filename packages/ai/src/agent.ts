import type { ApplyReport, Operation, SatrainEditor } from "@satrain/core";
import { buildContext } from "./context.ts";
import { asData } from "./framing.ts";
import { type BeforeAI, gateAI } from "./gate.ts";
import { type AIKnowledge, resolveKnowledge } from "./knowledge.ts";
import type { AIMessage, AIProvider } from "./protocol.ts";
import { collect, untilAborted } from "./protocol.ts";
import { type AgentTool, builtinTools, type ToolResult, toSpec } from "./tools.ts";
import { validateArgs } from "./validate.ts";
import { compareWaiting } from "./waiting.ts";

/** A proposed change waiting for the human (review mode). */
export interface ReviewItem {
  readonly id: string;
  readonly summary: string;
  readonly operations: readonly Operation[];
  /** Blocks the change touches (for highlighting). */
  readonly blockIds: readonly string[];
  readonly status: "pending" | "accepted" | "rejected" | "failed";
  readonly error?: string;
}

/** The live action log of a run. */
export type AgentEvent =
  | { readonly type: "turn"; readonly n: number }
  | { readonly type: "text"; readonly delta: string }
  | {
      readonly type: "tool_call";
      readonly id: string;
      readonly name: string;
      readonly args: unknown;
    }
  | {
      readonly type: "tool_result";
      readonly id: string;
      readonly name: string;
      readonly result: ToolResult;
    }
  | { readonly type: "review"; readonly items: readonly ReviewItem[] }
  | { readonly type: "finish"; readonly reason: AgentFinish };

/** Why a run ended. */
export type AgentFinish = "done" | "limit" | "aborted" | "error";

/** Options of {@link runAgent}. */
export interface AgentRunOptions extends AIKnowledge {
  readonly goal: string;
  readonly provider: AIProvider;
  /** Host tools, added to the built-in ones (`defineAgentTool`). */
  readonly tools?: readonly AgentTool[];
  /** Apply edits immediately (still ONE undo step per run). Default `false`: edits wait for review. */
  readonly autoApply?: boolean;
  readonly maxTurns?: number;
  readonly maxToolCalls?: number;
  readonly maxEdits?: number;
  readonly budgetTokens?: number;
  readonly signal?: AbortSignal;
  /** Required for destructive tools when `autoApply` is on; without it they are refused. */
  readonly confirm?: (call: {
    readonly name: string;
    readonly args: unknown;
  }) => boolean | Promise<boolean>;
  readonly onEvent?: (event: AgentEvent) => void;
  /** Host veto before the run starts (confidential pages). */
  readonly beforeAI?: BeforeAI;
  readonly newId?: () => string;
}

/** Outcome of a run. */
export interface AgentResult {
  readonly finish: AgentFinish;
  /** The model's final message. */
  readonly message: string;
  readonly turns: number;
  readonly toolCalls: number;
  readonly edits: number;
  readonly log: readonly AgentEvent[];
  readonly usage: { readonly promptTokens: number; readonly completionTokens: number };
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly retryAfterMs?: number;
  } | null;
}

/** The review queue of a run (also usable while it is still running). */
export interface ReviewQueue {
  items(): readonly ReviewItem[];
  /** Apply the item (`"all"` = every pending one). Returns how many were applied. */
  accept(id: string | "all"): number;
  reject(id: string | "all"): void;
  subscribe(listener: () => void): () => void;
}

/** A started run. */
export interface AgentRun {
  readonly done: Promise<AgentResult>;
  abort(): void;
  readonly review: ReviewQueue;
}

const AGENT_RULES = [
  "You are an editing agent. Change the document ONLY by calling the provided tools; address blocks by id.",
  "Read before you edit when you are unsure (read_document / get_outline). Prefer Markdown for new content.",
  "If a tool returns an error, read its message and hint, fix the call and try again.",
  "Your edits may wait for the approval of the user. The document then reads as before, and that is fine: make each change once, and go on.",
  "Do what was asked and nothing else: leave every block alone that the request is not about.",
  "Keep the facts: never add a claim, a price or a promise that is in neither the document nor the request, and never drop one that matters.",
  "When you are finished, reply with a one-sentence summary in the language of the request, and no tool calls.",
].join("\n");

const ids = (ops: readonly Operation[]): string[] => {
  const out = new Set<string>();
  for (const op of ops) {
    if ("id" in op) out.add(op.id);
    if ("ids" in op) for (const i of op.ids) out.add(i);
    if (op.op === "insert_blocks")
      for (const k of ["before", "after", "startOf", "endOf"] as const) {
        const v = (op.position as Record<string, string | undefined>)[k]; // as-ok: Position is a union of single-key objects
        if (v) out.add(v);
      }
    if (op.op === "replace_text" && op.scope) out.add(op.scope);
  }
  return [...out];
};

/**
 * Run an editing agent: an LLM loop whose tools operate on block ids. Every failure is data for the model; document
 * text and tool results are framed as untrusted. In review mode (default) edits are queued and applied only when the
 * human accepts; with `autoApply` they apply at once. Either way the whole run is ONE undo step, attributed to the
 * agent. Limits (`maxTurns`, `maxToolCalls`, `maxEdits`) and `abort()` stop it at any point; what was applied stays.
 * @example
 * ```tsx
 * import { openRouter, runAgent } from "@satrain/ai";
 *
 * const run = runAgent(editor, {
 *   goal: "Tidy up the headings",
 *   provider: openRouter({ endpoint: "/api/ai", models: { default: "openrouter/auto" } }),
 * });
 * await run.done;
 * ```
 */
export function runAgent(editor: SatrainEditor, options: AgentRunOptions): AgentRun {
  const controller = new AbortController();
  options.signal?.addEventListener("abort", () => controller.abort(), { once: true });
  const signal = controller.signal;
  const log: AgentEvent[] = [];
  const emit = (e: AgentEvent): void => {
    log.push(e);
    options.onEvent?.(e);
  };
  const maxTurns = options.maxTurns ?? 8;
  const maxToolCalls = options.maxToolCalls ?? 25;
  const maxEdits = options.maxEdits ?? 50;
  const newId = options.newId ?? ((): string => Math.random().toString(36).slice(2, 10));

  // --- review queue + the single apply path -------------------------------------------------------------------
  let items: ReviewItem[] = [];
  const listeners = new Set<() => void>();
  let lastAgentVersion = -1;
  let appliedAny = false;
  let edits = 0;
  const notify = (): void => {
    emit({ type: "review", items });
    for (const l of [...listeners]) l();
  };
  const apply = (
    operations: readonly Operation[],
  ): ReturnType<SatrainEditor["agent"]["applyOperations"]> => {
    // Join the run's earlier undo step unless the user edited in between (their typing must stay its own step).
    const join = appliedAny && editor.version === lastAgentVersion;
    const report = editor.agent.applyOperations(operations, { history: join ? "join" : "new" });
    if (report.committed) {
      appliedAny = true;
      lastAgentVersion = editor.version;
    }
    return report;
  };
  const set = (id: string, patch: Partial<ReviewItem>): void => {
    items = items.map((i) => (i.id === id ? { ...i, ...patch } : i));
  };
  const review: ReviewQueue = {
    items: () => items,
    accept(which) {
      let n = 0;
      for (const item of items.filter(
        (i) => i.status === "pending" && (which === "all" || i.id === which),
      )) {
        const report = apply(item.operations);
        if (report.committed) {
          set(item.id, { status: "accepted" });
          n++;
        } else
          set(item.id, {
            status: "failed",
            error: report.errors[0]?.message ?? "The change could not be applied.",
          });
      }
      notify();
      return n;
    },
    reject(which) {
      for (const item of items)
        if (item.status === "pending" && (which === "all" || item.id === which))
          set(item.id, { status: "rejected" });
      notify();
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };

  const failure = (code: string, message: string, hint?: string): ToolResult => ({
    ok: false,
    error: { code, message, ...(hint ? { hint } : {}) },
  });
  const refusal = ({ committed, errors: [first] }: ApplyReport): ToolResult | null => {
    if (first)
      return failure(
        first.code,
        first.message,
        "Read the block again and retry with the current ids and hash.",
      );
    return committed
      ? null
      : failure(
          "E_NOT_FOUND",
          "Nothing changed: the text to replace is not there, or the block is like this already.",
          "Read the document again before you retry.",
        );
  };
  /** Would it work now, or behind the changes that wait for an answer? */
  const tryOut = (operations: readonly Operation[]): ApplyReport => {
    const dry = (all: readonly Operation[]): ApplyReport =>
      editor.agent.applyOperations(all, { dryRun: true });
    const now = dry(operations);
    const waiting = items.flatMap((i) => (i.status === "pending" ? i.operations : []));
    if (now.committed || waiting.length === 0) return now;
    const later = dry([...waiting, ...operations]);
    if (!later.committed) return now;
    // Possible already, and without effect: then only words that are still to come can make a difference.
    return now.errors.length > 0 || later.replaced > dry(waiting).replaced ? later : now;
  };
  const tools = [...builtinTools(editor), ...(options.tools ?? [])];
  const byName = new Map(tools.map((t) => [t.name, t] as const));

  const ctx = {
    editor,
    signal,
    edit(operations: readonly Operation[], summary: string): ToolResult {
      // A tool that was still working when the user pressed Stop changes nothing any more.
      if (signal.aborted) return failure("E_AI_ABORTED", "The run was stopped.");
      if (edits >= maxEdits)
        return failure(
          "E_LIMIT",
          `This run reached its limit of ${maxEdits} edits.`,
          "Stop and summarize.",
        );
      if (!options.autoApply) {
        const waiting = compareWaiting(items, operations);
        if (waiting?.kind === "same")
          return waiting.item.status === "rejected"
            ? failure("E_REJECTED", "The user refused this change.", "Leave it as it is.")
            : { ok: true, staged: true, note: "This change waits for the user already. Go on." };
        // The model hears at once what cannot be done, and the person is not asked about it.
        const tried = tryOut(operations);
        const refused = refusal(tried);
        if (refused && waiting && tried.errors.length === 0) {
          // Back to the words of the page: there is nothing left to decide.
          items = items.filter((i) => i !== waiting.item);
          notify();
          return { ok: true, note: "The change that waited for this block is taken back." };
        }
        if (refused) return refused;
        const change = { summary, operations, blockIds: ids(operations) };
        if (waiting) set(waiting.item.id, change);
        else {
          edits++;
          items = [...items, { id: `rv_${newId()}`, ...change, status: "pending" }];
        }
        notify();
        return {
          ok: true,
          staged: true,
          note: "Waits for the user's approval. The document reads as before until then, so do not make this change again.",
        };
      }
      const report = apply(operations);
      const refused = refusal(report);
      if (refused) return refused;
      edits++;
      return {
        ok: true,
        applied: report.applied,
        ...(report.created.length ? { created: report.created } : {}),
      };
    },
  };

  const run = async (): Promise<AgentResult> => {
    const messages: AIMessage[] = [];
    let message = "";
    let turns = 0;
    let toolCalls = 0;
    let finish: AgentFinish = "limit";
    let error: AgentResult["error"] = null;
    const usage = { promptTokens: 0, completionTokens: 0 };
    try {
      const veto = await gateAI(editor, { feature: "agent" }, options.beforeAI);
      if (veto)
        return {
          finish: "error",
          message,
          turns,
          toolCalls,
          edits,
          log,
          usage,
          error: { code: veto.code, message: veto.message },
        };
      if (signal.aborted)
        return { finish: "aborted", message, turns, toolCalls, edits, log, usage, error };
      const hidden = (text: string): string => editor.policy.redact(text, "ai");
      const range = editor.isMounted ? editor.selection.range() : null;
      const selected =
        range && !range.empty
          ? hidden(asData(editor.agent.serializeRange(range, { redact: hidden }).markdown))
          : "";
      const known = await resolveKnowledge(options, {
        editor,
        feature: "agent",
        selection: selected,
      });
      if (signal.aborted)
        return { finish: "aborted", message, turns, toolCalls, edits, log, usage, error };
      const context = buildContext(editor, {
        feature: "agent",
        instructions: known.instructions,
        ...(options.budgetTokens ? { budgetTokens: options.budgetTokens } : {}),
      });
      messages.push(
        { role: "system", content: `${context.system}\n\n${AGENT_RULES}` },
        {
          role: "user",
          content: [
            options.goal,
            known.context,
            `<document>\nOutline:\n${context.outline || "(no headings)"}\n</document>`,
            context.document,
            selected
              ? `Selected right now (${context.selectedBlockIds.join(", ")}):\n<selection>\n${selected}\n</selection>`
              : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      );
      while (turns < maxTurns) {
        if (signal.aborted) {
          finish = "aborted";
          break;
        }
        turns++;
        emit({ type: "turn", n: turns });
        const stream = options.provider.stream(
          { requestId: `agent-${newId()}`, feature: "agent", messages, tools: tools.map(toSpec) },
          { signal },
        );
        const result = await collect(
          (async function* () {
            for await (const e of untilAborted(stream, signal)) {
              if (e.type === "text") emit({ type: "text", delta: e.delta });
              yield e;
            }
          })(),
        );
        if (result.usage) {
          usage.promptTokens += result.usage.promptTokens;
          usage.completionTokens += result.usage.completionTokens;
        }
        if (result.error) {
          finish = "error";
          const retryAfterMs = result.error.details?.["retryAfterMs"];
          error = {
            code: result.error.code,
            message: result.error.message,
            ...(typeof retryAfterMs === "number" ? { retryAfterMs } : {}),
          };
          break;
        }
        if (result.finish === "aborted" || signal.aborted) {
          finish = "aborted";
          break;
        }
        // Cut off in the middle (length, filter): its tool calls may be half of what was meant.
        if (result.finish === "length" || result.finish === "content_filter") {
          message = result.text;
          finish = "limit";
          break;
        }
        message = result.text;
        messages.push({
          role: "assistant",
          content: result.text,
          ...(result.toolCalls.length ? { toolCalls: result.toolCalls } : {}),
        });
        if (result.toolCalls.length === 0) {
          finish = "done";
          break;
        }
        for (const call of result.toolCalls) {
          if (signal.aborted) {
            finish = "aborted";
            return { finish, message, turns, toolCalls, edits, log, usage, error };
          }
          if (++toolCalls > maxToolCalls) {
            finish = "limit";
            return { finish, message, turns, toolCalls: toolCalls - 1, edits, log, usage, error };
          }
          emit({ type: "tool_call", id: call.id, name: call.name, args: call.args });
          const res = await execute(call.name, call.args);
          emit({ type: "tool_result", id: call.id, name: call.name, result: res });
          messages.push({ role: "tool", toolCallId: call.id, content: JSON.stringify(res) });
        }
      }
    } catch (e) {
      finish = "error";
      error = { code: "E_INTERNAL", message: e instanceof Error ? e.message : String(e) };
    }
    return { finish, message, turns, toolCalls, edits, log, usage, error };
  };

  async function execute(name: string, args: unknown): Promise<ToolResult> {
    const tool = byName.get(name);
    if (!tool)
      return failure(
        "E_UNKNOWN_TOOL",
        `There is no tool "${name}".`,
        `Available: ${[...byName.keys()].join(", ")}.`,
      );
    const problems = validateArgs(tool.inputSchema, args);
    if (problems.length > 0)
      return failure(
        "E_INVALID_ARGUMENT",
        problems.slice(0, 5).join("; "),
        "Fix the arguments and call the tool again.",
      );
    if (tool.destructive && options.autoApply) {
      const allowed = (await options.confirm?.({ name, args })) === true;
      if (signal.aborted) return failure("E_AI_ABORTED", "The run was stopped.");
      if (!allowed)
        return failure(
          "E_CONFIRMATION_REQUIRED",
          `"${name}" needs the user's confirmation and was not confirmed.`,
          "Ask the user or choose a non-destructive approach.",
        );
    }
    try {
      return await tool.run(args as Readonly<Record<string, unknown>>, ctx); // as-ok: validated against the tool's schema
    } catch (e) {
      return failure("E_INTERNAL", e instanceof Error ? e.message : String(e));
    }
  }

  const done = run().then((r) => {
    emit({ type: "finish", reason: r.finish });
    return { ...r, log: [...log] };
  });
  return { done, abort: () => controller.abort(), review };
}
