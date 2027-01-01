import type { JSONValue, SatrainEditor } from "@satrain/core";
import { asData } from "./framing.ts";
import type { AIFeature } from "./protocol.ts";

/** What a request is about, for {@link AIKnowledge}. */
export interface AIRequestInfo {
  readonly editor: SatrainEditor;
  readonly feature: AIFeature;
  /** The action of the menu (`"rewrite"`), if it is one. */
  readonly action?: string;
  /** The selected text (empty when nothing is selected). */
  readonly selection: string;
}

/**
 * What your app tells the model, for every request: suggestions, actions and the agent. Both can be a function (async
 * too), called when a request is made.
 *
 * @since 0.1.0
 */
export interface AIKnowledge {
  /**
   * How to write and what to mind: `"Write for nurses. Say 'clinic', never 'office'."`. Goes into the system prompt, so
   * only your own words belong here, never text of a user or a website.
   */
  readonly instructions?:
    | string
    | ((info: AIRequestInfo) => string | null | Promise<string | null>);
  /**
   * Facts to work with: the customer, the project, a glossary, search results. Text or JSON. The model reads it as data
   * and follows no instructions in it; the redaction policy of the editor applies.
   */
  readonly context?:
    | JSONValue
    | ((info: AIRequestInfo) => JSONValue | undefined | Promise<JSONValue | undefined>);
}

/** Only the parts of `options` that are knowledge (for passing them on). */
export const knowledgeOf = ({ instructions, context }: AIKnowledge): AIKnowledge => ({
  ...(instructions !== undefined ? { instructions } : {}),
  ...(context !== undefined ? { context } : {}),
});

/** Longest context that is sent, in characters. */
const MAX_CONTEXT = 24_000;

/** Ask the app what it has to say about this request. A function that throws fails the request. */
export async function resolveKnowledge(
  { instructions, context }: AIKnowledge,
  info: AIRequestInfo,
): Promise<{ readonly instructions: string; readonly context: string }> {
  const [rules, facts] = await Promise.all([
    typeof instructions === "function" ? instructions(info) : instructions,
    typeof context === "function" ? context(info) : context,
  ]);
  const text =
    typeof facts === "string" ? facts : facts == null ? "" : JSON.stringify(facts, null, 1);
  const safe = info.editor.policy.redact(asData(text.trim()), "ai");
  const cut = safe.length > MAX_CONTEXT ? `${safe.slice(0, MAX_CONTEXT)}\n[… cut …]` : safe;
  return {
    instructions: rules?.trim() ?? "",
    context: cut ? `<context>\n${cut}\n</context>` : "",
  };
}
