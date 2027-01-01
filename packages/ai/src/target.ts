import type { JSONObject, RangeMarkdown, SatrainEditor } from "@satrain/core";
import { type TrackedRange, trackRange } from "./track-range.ts";

/** What an action works on, as it was when the action began. */
export interface AITarget {
  /** `null` when nothing is selected. */
  readonly read: RangeMarkdown | null;
  /** What may leave the editor. */
  readonly markdown: string;
  /** Originals for the tokens in `markdown`: what Markdown cannot say, and what the policy hides. */
  readonly kept: readonly JSONObject[];
  readonly text: string;
  /** Can an answer take the place of the selection? Not when there is nothing in it to rewrite, or some of it is hidden. */
  readonly replaceable: boolean;
  /** The language of the code, when it is code. */
  readonly language: string | null;
}

const TOKEN = /⟦\s*\d+\s*:?\s*([^⟦⟧]*)⟧/g;

/** An answer for people: the names instead of the tokens. */
export const withoutTokens = (text: string): string => text.replace(TOKEN, "$1");

/** Read what is selected now, and follow it through the edits of others. */
export function aiTarget(editor: SatrainEditor): { target: AITarget; place: TrackedRange } {
  const range = editor.selection.range();
  if (range.empty) {
    return {
      target: { read: null, markdown: "", kept: [], text: "", replaceable: false, language: null },
      place: trackRange(editor, range.from, range.to),
    };
  }
  const redact = (text: string): string => editor.policy.redact(text, "ai");
  const read = editor.agent.serializeRange(range, { redact });
  const { kept } = read;
  // Still something to hide: a word that is spread over two formats, or code. Then the answer cannot take its place.
  const markdown = redact(read.markdown);
  const whole = markdown === read.markdown;
  const place = trackRange(editor, read.from, read.to);
  const code = editor.tiptap.state.doc.resolve(read.from).parent.attrs["language"];
  return {
    target: {
      read,
      markdown,
      kept,
      text: editor.selection.textBetween(read.from, read.to),
      replaceable: whole && markdown.replace(TOKEN, "").trim() !== "",
      language: read.shape === "code" && typeof code === "string" ? code : null,
    },
    place,
  };
}

/** The words of blocks, one block per line: what two versions are compared by. */
export function wordsOf(blocks: readonly JSONObject[]): string {
  const lines: string[] = [];
  const walk = (node: JSONObject): string => {
    const { text, attrs, content } = node;
    if (typeof text === "string") return text;
    const inner = (Array.isArray(content) ? content : []) as JSONObject[]; // as-ok: nodes hold nodes
    if (inner.length === 0) {
      const a = (attrs ?? {}) as JSONObject; // as-ok: attributes are JSON
      const name = [a["label"], a["char"], a["value"], a["latex"]].find(
        (v) => typeof v === "string",
      );
      return typeof name === "string" ? name : node["type"] === "hardBreak" ? "\n" : "";
    }
    const isLine = inner.some((c) => typeof c["text"] === "string" || c["type"] === "hardBreak");
    const words = inner.map(walk).join("");
    if (isLine) lines.push(words);
    return isLine ? "" : words;
  };
  for (const block of blocks) {
    const rest = walk(block);
    if (rest) lines.push(rest);
  }
  return lines.join("\n");
}
