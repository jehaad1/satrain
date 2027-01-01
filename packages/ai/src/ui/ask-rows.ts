import type { SatrainEditor } from "@satrain/core";
import type { ActionParam, AIAction } from "../actions.ts";

/** What was put into the field so far: words, and the action that still waits for something. */
export interface AskDraft {
  readonly text: string;
  readonly action: AIAction | null;
  readonly params: Readonly<Record<string, string>>;
}
// module-state-ok: immutable empty value
export const NO_DRAFT: AskDraft = { text: "", action: null, params: {} };

/** A row under the field. */
export interface AskRow {
  readonly id: string;
  readonly label: string;
  /** The drawing of this action; none for a value. */
  readonly icon?: string;
  readonly hint?: string | undefined;
  readonly deeper?: boolean;
  readonly checked?: boolean;
  readonly run: () => void;
}
export interface AskGroup {
  readonly id: string;
  readonly label: string | null;
  readonly rows: readonly AskRow[];
}

const LANGUAGES: Readonly<Record<string, string>> = {
  English: "en",
  Arabic: "ar",
  French: "fr",
  Spanish: "es",
  German: "de",
  Turkish: "tr",
  Urdu: "ur",
  Chinese: "zh",
  Japanese: "ja",
};

/** A text of the catalogs, or `other` where they have none (what a host added). */
const said = (editor: SatrainEditor, key: string, other: string): string => {
  const text = editor.t.t(key as never); // as-ok: a key made of an id; an unknown one comes back as it is
  return text === key ? other : text;
};
export const actionLabel = (editor: SatrainEditor, action: { id: string; label: string }): string =>
  said(editor, `ai.action.${action.id}`, action.label);

/** A value of a list in the reader's language: tones from the catalogs, languages from the browser. */
export function optionLabel(editor: SatrainEditor, param: ActionParam, value: string): string {
  const code = param.name === "language" ? LANGUAGES[value] : undefined;
  if (code)
    try {
      const name = new Intl.DisplayNames([editor.locale], { type: "language" }).of(code);
      if (name && name !== code) return name.charAt(0).toLocaleUpperCase() + name.slice(1);
    } catch {
      // a locale this browser does not know
    }
  return said(
    editor,
    `ai.${param.name}.${value}`,
    value.charAt(0).toLocaleUpperCase() + value.slice(1),
  );
}
export const paramLabel = (editor: SatrainEditor, param: ActionParam): string =>
  param.name === "tone"
    ? editor.t.t("ai.paramTone")
    : param.name === "language"
      ? editor.t.t("ai.paramLanguage")
      : param.label;

/** Is `typed` looking for one of these names? It begins one of their words; from three letters on it may stand inside. */
export function looksFor(typed: string, ...names: readonly string[]): boolean {
  const words = typed.trim().toLocaleLowerCase();
  return names.some((name) => {
    const at = name.toLocaleLowerCase();
    return (
      (words.length > 2 && at.includes(words)) ||
      at.split(/[\s&/]+/).some((w) => w.startsWith(words) || w.replace(/^ال/, "").startsWith(words))
    );
  });
}

/** The action that takes whatever is typed: the first one that needs words and nothing else. */
export const promptAction = (actions: readonly AIAction[]): AIAction | undefined =>
  actions.find((a) => a.freePrompt && !a.params?.length);

/** What an action still wants to know before it can run. */
export const wants = (draft: AskDraft): ActionParam | undefined =>
  draft.action?.params?.find((p) => !(p.name in draft.params));
