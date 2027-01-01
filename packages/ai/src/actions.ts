import type { BlockId, Operation, SatrainEditor } from "@satrain/core";
import type { JSONSchema } from "./protocol.ts";

/** Where an action is offered. */
export type ActionScope = "none" | "selection" | "any";
/** What happens to the result: swap the selection, insert below, or just show it. */
export type ActionOutput = "replace" | "insert" | "panel";

/** A parameter the user picks before running an action (tone, language). */
export interface ActionParam {
  readonly name: string;
  /** Label key suffix / literal label. */
  readonly label: string;
  readonly options?: readonly string[];
  /** Allow typing any value (a language the list lacks). */
  readonly free?: boolean;
  readonly default?: string;
}

/** Input of {@link AIAction.prompt}. */
export interface ActionInput {
  /** The selection as Markdown (the model gets it anyway; it is here for tasks that depend on it). */
  readonly selection: string;
  readonly params: Readonly<Record<string, string>>;
  /** What the user typed for free-prompt actions. */
  readonly userPrompt: string;
}

/** Where the value of a structured action is used. */
export interface ActionPlace {
  readonly editor: SatrainEditor;
  /** The block that the caret (or the end of the selection) was in. */
  readonly blockId: BlockId | null;
}

/** An AI action of the menu (`defineAIAction`). `Value`: what an action with a `schema` answers with. */
export interface AIAction<Value = unknown> {
  readonly id: string;
  /** Default (English) label; the UI looks up `ai.action.<id>` first so locales can translate it. */
  readonly label: string;
  readonly scope: ActionScope;
  readonly output: ActionOutput;
  readonly params?: readonly ActionParam[];
  /** The action needs the user's own words (generate / ask). */
  readonly freePrompt?: boolean;
  readonly temperature?: number;
  /**
   * The task in one or two sentences. The page, the selection and the rules for the answer (Markdown only, no preamble,
   * the same language) are added by the editor.
   */
  prompt(input: ActionInput): string;
  /**
   * Ask for data instead of text: the answer is JSON that fits this JSON Schema. It is checked, and asked for once more
   * when it does not fit, so the functions below never see anything else.
   *
   * @since 0.1.0
   */
  readonly schema?: JSONSchema;
  /** The value as Markdown: what is shown, and what is written into the page. Without it the JSON itself is shown. */
  toMarkdown?(value: Value): string;
  /** What accepting does, when it is more than writing the Markdown: these changes, as one undo step. */
  toOperations?(value: Value, place: ActionPlace): readonly Operation[];
}

/**
 * Declare an action.
 * @example
 * ```tsx
 * import { defineAIAction } from "@satrain/ai";
 *
 * export const simpler = defineAIAction({
 *   id: "simpler",
 *   label: "Use simpler words",
 *   scope: "selection",
 *   output: "replace",
 *   prompt: () => "Rewrite the selection with simpler words.",
 * });
 *
 * // Data instead of text: checked against the schema before it is used.
 * export const tasks = defineAIAction({
 *   id: "tasks",
 *   label: "Find the tasks",
 *   scope: "any",
 *   output: "insert",
 *   prompt: () => "List every task that somebody still has to do.",
 *   schema: {
 *     type: "object",
 *     properties: { tasks: { type: "array", items: { type: "string" } } },
 *     required: ["tasks"],
 *     additionalProperties: false,
 *   },
 *   toMarkdown: (found: { tasks: string[] }) => found.tasks.map((t) => `- [ ] ${t}`).join("\n"),
 * });
 * ```
 */
export function defineAIAction<Value = unknown>(action: AIAction<Value>): AIAction<Value> {
  return action;
}

/** The end of every task: the answer goes into the page as it is. */
export const ONLY_OUTPUT: string =
  "Reply with ONLY the resulting text as Markdown: no preamble, no explanation, no surrounding quotes or fence. " +
  "Write in the language and script of the original text unless told otherwise; where there is none, in the language of the request.";

/** The tones offered by "Change tone". */
export const TONES: readonly string[] = [
  "professional",
  "casual",
  "friendly",
  "confident",
  "formal",
  "direct",
  "empathetic",
];

/** The built-in actions. */
export const defaultActions: readonly AIAction[] = [
  defineAIAction({
    id: "generate",
    label: "Generate",
    scope: "none",
    output: "insert",
    freePrompt: true,
    prompt: (i) =>
      `Write what the user asks for and insert it at the caret.\nRequest: ${i.userPrompt}`,
  }),
  defineAIAction({
    id: "continue",
    label: "Continue writing",
    scope: "none",
    output: "insert",
    prompt: () =>
      "Continue writing from where the caret is, matching the style, language and direction of the surrounding text. Write one to three paragraphs.",
  }),
  defineAIAction({
    id: "summarize",
    label: "Summarize page",
    scope: "none",
    output: "insert",
    prompt: () =>
      "Summarize the whole document in a short paragraph followed by 3-5 bullet points.",
  }),
  defineAIAction({
    id: "outline",
    label: "Create outline",
    scope: "none",
    output: "insert",
    prompt: () =>
      "Create an outline (a nested bullet list) for what this document covers or should cover.",
  }),
  defineAIAction({
    id: "rewrite",
    label: "Rewrite",
    scope: "selection",
    output: "replace",
    prompt: () =>
      "Rewrite the selected text so it reads better. Keep the meaning and the language.",
  }),
  defineAIAction({
    id: "shorter",
    label: "Make shorter",
    scope: "selection",
    output: "replace",
    prompt: () => "Make the selected text shorter without losing the key points.",
  }),
  defineAIAction({
    id: "longer",
    label: "Make longer",
    scope: "selection",
    output: "replace",
    prompt: () => "Expand the selected text with relevant detail.",
  }),
  defineAIAction({
    id: "grammar",
    label: "Fix grammar & spelling",
    scope: "selection",
    output: "replace",
    temperature: 0,
    prompt: () =>
      "Fix grammar, spelling and punctuation in the selected text. Change nothing else: where nothing is wrong, answer with the same text.",
  }),
  defineAIAction({
    id: "tone",
    label: "Change tone",
    scope: "selection",
    output: "replace",
    params: [{ name: "tone", label: "Tone", options: TONES, default: "professional" }],
    prompt: (i) =>
      `Rewrite the selected text in a ${i.params["tone"] ?? "professional"} tone. Keep the meaning and the language.`,
  }),
  defineAIAction({
    id: "translate",
    label: "Translate",
    scope: "selection",
    output: "replace",
    params: [
      {
        name: "language",
        label: "Language",
        options: [
          "English",
          "Arabic",
          "French",
          "Spanish",
          "German",
          "Turkish",
          "Urdu",
          "Chinese",
          "Japanese",
        ],
        free: true,
        default: "English",
      },
    ],
    prompt: (i) =>
      `Translate the selected text into ${i.params["language"] ?? "English"}. Keep the formatting.`,
  }),
  defineAIAction({
    id: "explain",
    label: "Explain",
    scope: "selection",
    output: "panel",
    prompt: () => "Explain the selected text in simple words, in the same language.",
  }),
  defineAIAction({
    id: "ask",
    label: "Ask AI…",
    scope: "any",
    output: "replace",
    freePrompt: true,
    prompt: (i) =>
      `${i.selection ? `Apply the request to the selected text and return the replacement.\n` : "Write what the user asks for.\n"}Request: ${i.userPrompt}`,
  }),
];
