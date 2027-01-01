import { SatrainError } from "../internal/errors.ts";
import type { JSONObject } from "../internal/json.ts";
import { ProseDOMParser, type Schema } from "../kernel/index.ts";
import { markTaskLists } from "../paste/clean/tasks.ts";

/** Parse untrusted HTML into document JSON using the schema's parse rules. Needs a DOM (the `document` option). */
export function htmlToJSON(html: string, schema: Schema, document: Document | null): JSONObject {
  if (!document?.defaultView) {
    throw new SatrainError(
      "E_UNSUPPORTED",
      "HTML import needs a DOM: pass the `document` option (`window.document` of jsdom or happy-dom) where there is no page.",
    );
  }
  const parsed = new document.defaultView.DOMParser().parseFromString(html, "text/html");
  markTaskLists(parsed.body);
  // What the editor wrote itself has no spaces for looks: each one was typed (EC-DOC-02).
  const own = parsed.body.querySelector("[data-id], [class^='satrain-']") !== null;
  const node = ProseDOMParser.fromSchema(schema).parse(parsed.body, { preserveWhitespace: own });
  return node.toJSON() as JSONObject; // as-ok: PM JSON is JSON-safe
}
