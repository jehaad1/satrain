import type { JSONObject } from "../internal/json.ts";
import type { ProseNode, Schema } from "../kernel/index.ts";

/**
 * What a node without letters says in plain text: its own words (`spec.satrainText`: a mention, a date, an emoji), else
 * the name of a file, the title or the address of a link card, the source of a formula.
 */
export function leafText({ type, attrs }: ProseNode): string {
  if (type.name === "hardBreak") return "\n";
  const own = type.spec["satrainText"];
  if (typeof own === "function") return String(own({ attrs }));
  return String(attrs["name"] || attrs["title"] || attrs["url"] || attrs["latex"] || "");
}

/** Plain-text export: blocks separated by blank lines, hard breaks as newlines. */
export function docToText(doc: ProseNode): string {
  return doc.textBetween(0, doc.content.size, "\n\n", (node) =>
    node.type.name === "divider" ? "---" : leafText(node),
  );
}

/** Plain-text import: blank-line separated paragraphs; single newlines become hard breaks when available. */
export function textToJSON(text: string, schema: Schema): JSONObject {
  const hasBreak = "hardBreak" in schema.nodes;
  const paragraphs = text
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split(/\n{2,}/);
  const content: JSONObject[] = paragraphs.map((p) => {
    const lines = p.split("\n");
    const inline: JSONObject[] = [];
    lines.forEach((line, i) => {
      if (i > 0) inline.push(hasBreak ? { type: "hardBreak" } : { type: "text", text: " " });
      if (line !== "") inline.push({ type: "text", text: line });
    });
    return inline.length > 0 ? { type: "paragraph", content: inline } : { type: "paragraph" };
  });
  return { type: "doc", content };
}
