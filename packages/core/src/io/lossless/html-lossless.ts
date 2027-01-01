import { SatrainError } from "../../internal/errors.ts";
import type { JSONObject } from "../../internal/json.ts";
import { hashString } from "../../stores/hash.ts";

/** Result of importing lossless HTML. */
export interface LosslessHtmlImport {
  /** The embedded canonical JSON, when the visible HTML is unchanged since export. */
  readonly json: JSONObject | null;
  /** `true` ⇒ exact restore. `false` ⇒ the HTML was edited (or has no payload): parse the visible `body` instead. */
  readonly exact: boolean;
  /** Visible HTML (for parsing when not exact). */
  readonly body: string;
}

const OPEN = '<article data-satrain-doc="1"';
const SCRIPT = '<script type="application/satrain+json">';
const HASH_RE = /data-satrain-hash="([0-9a-z]+)"/;

function escapeJsonForScript(json: string): string {
  return json
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

/**
 * Self-contained HTML that renders anywhere AND re-imports exactly: the visible semantic markup plus the canonical
 * JSON payload bound to it by a hash. Editing the visible HTML invalidates the binding (reported, never silently trusted).
 * @example
 * ```tsx
 * import { exportHtmlLossless, importHtmlLossless } from "@satrain/core";
 *
 * const html = exportHtmlLossless(editor.getJSON(), editor.getHTML());
 * importHtmlLossless(html); // the same document, ids included
 * ```
 */
export function exportHtmlLossless(json: JSONObject, bodyHtml: string): string {
  const attrs = (json["attrs"] ?? {}) as { dir?: unknown; lang?: unknown };
  // The JSON is the caller's and may never have been loaded: nothing in it may end the tag (EC-SEC-17).
  const dir = attrs.dir === "rtl" || attrs.dir === "ltr" ? ` dir="${attrs.dir}"` : "";
  const lang = /^[\w-]+$/.test(String(attrs.lang ?? "")) ? ` lang="${attrs.lang}"` : "";
  const payload = escapeJsonForScript(JSON.stringify(json));
  return `${OPEN} data-satrain-hash="${hashString(bodyHtml)}"${dir}${lang}>${bodyHtml}${SCRIPT}${payload}</script></article>`;
}

/** Inspect lossless HTML: decide whether the embedded payload may be trusted for an exact restore. */
export function importHtmlLossless(html: string): LosslessHtmlImport {
  const trimmed = html.trim();
  if (!trimmed.startsWith(OPEN)) return { json: null, exact: false, body: html };
  // The payload has no `<` of its own, so the last one is it (a search from every other one takes minutes).
  const at = trimmed.lastIndexOf(SCRIPT);
  const script = /^([\s\S]*?)<\/script>\s*<\/article>$/.exec(trimmed.slice(at + SCRIPT.length));
  const hash = HASH_RE.exec(trimmed.slice(0, trimmed.indexOf(">") + 1))?.[1];
  const bodyStart = trimmed.indexOf(">") + 1;
  if (at < 0 || !script || !hash)
    return { json: null, exact: false, body: trimmed.slice(bodyStart) };
  const body = trimmed.slice(bodyStart, at);
  let json: JSONObject | null = null;
  try {
    json = JSON.parse(script[1] ?? "") as JSONObject;
  } catch {
    throw new SatrainError("E_SCHEMA", "The embedded Satrain payload is not valid JSON.");
  }
  return { json: hashString(body) === hash ? json : null, exact: hashString(body) === hash, body };
}
