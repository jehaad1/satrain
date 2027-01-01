import type { JSONObject, SatrainEditor } from "@satrain/core";
import type { MountOptions } from "./mount.tsx";

/** What `value` holds, as text: the document (`json`, keeps everything), or an export of it. */
export type ValueFormat = "json" | "html" | "markdown" | "text";

/** Content and how to read it. */
export type Source = Pick<MountOptions, "content" | "contentType">;

/** An empty document. */
export const EMPTY: Source = { content: "", contentType: "text" };
/** The names of {@link ValueFormat}. */
// module-state-ok: immutable lookup, never mutated
export const FORMATS: readonly string[] = ["json", "html", "markdown", "text"];

/** The document as text in a format. Nothing is written for an empty one. */
export function read(editor: SatrainEditor, format: ValueFormat): string {
  if (editor.isEmpty()) return "";
  if (format === "html") return editor.getHTML();
  if (format === "markdown") return editor.getMarkdown().output;
  if (format === "text") return editor.getText();
  return JSON.stringify(editor.getJSON());
}

/** What a page set as the value, as content for the editor. */
export function sourceOf(
  value: string | JSONObject | null | undefined,
  format: ValueFormat,
): Source {
  if (value === null || value === undefined || value === "") return EMPTY;
  if (typeof value !== "string") return { content: value, contentType: "json" };
  return { content: value, contentType: format };
}

/** The browser's own sentence for an empty required field, in the person's language. */
export function missingText(doc: Document): string {
  const probe = doc.createElement("textarea");
  probe.required = true;
  return probe.validationMessage || "Please fill out this field.";
}
