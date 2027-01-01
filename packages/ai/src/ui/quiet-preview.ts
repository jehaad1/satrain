import type { JSONObject, JSONValue, SatrainEditor } from "@satrain/core";

/** Attributes whose address the browser fetches as soon as the block is drawn. */
const LOADS = /^(src|poster|image|favicon|avatarUrl)$/;

/** Every address in `value` that is fetched when it is drawn; `data:` and `blob:` ask nobody. */
function addresses(value: JSONValue | undefined, found: Set<string> = new Set()): Set<string> {
  if (typeof value !== "object" || value === null) return found;
  const embed = "type" in value && value["type"] === "embed" ? value["attrs"] : null;
  if (typeof embed === "object" && embed !== null && "url" in embed) add(embed["url"], found);
  for (const [name, inner] of Object.entries(value))
    if (LOADS.test(name)) add(inner, found);
    else addresses(inner, found);
  return found;
}
function add(address: JSONValue | undefined, found: Set<string>): void {
  if (typeof address === "string" && address !== "" && !/^(data|blob):/i.test(address))
    found.add(address);
}

// module-state-ok: per-editor memo (WeakMap), rebuilt when the document changes
const known = new WeakMap<
  SatrainEditor,
  { readonly version: number; readonly set: ReadonlySet<string> }
>();
function addressesOf(editor: SatrainEditor): ReadonlySet<string> {
  const { version } = editor;
  const hit = known.get(editor);
  if (hit?.version === version) return hit.set;
  const set = addresses(editor.getJSON());
  known.set(editor, { version, set });
  return set;
}

const words = (text: string, href?: string): JSONObject => ({
  type: "text",
  text,
  ...(href ? { marks: [{ type: "link", attrs: { href } }] } : {}),
});

/**
 * Blocks a model wrote, as they may be shown before the person took them: a picture (or anything else that is fetched
 * by itself) from an address the document does not have is written as that address. Fetching it could carry words of
 * the document away, and nobody has agreed to anything yet.
 */
export function quietPreview(
  editor: SatrainEditor,
  blocks: readonly JSONObject[],
): readonly JSONObject[] {
  if (addresses(blocks).size === 0) return blocks;
  const own = addressesOf(editor);
  const quiet = (node: JSONObject): JSONObject => {
    const { attrs, content } = node;
    const [strange] = [...addresses({ type: node["type"] ?? "", attrs: attrs ?? null })].filter(
      (address) => !own.has(address),
    );
    if (strange === undefined)
      return Array.isArray(content)
        ? { ...node, content: content.map((c) => quiet(c as JSONObject)) } // as-ok: nodes hold nodes
        : node;
    const { alt, title, name } = (attrs ?? {}) as JSONObject; // as-ok: it has an address in it
    const label = [alt, title, name].find((t) => typeof t === "string" && t !== "");
    if (node["type"] === "emoji") return words(typeof label === "string" ? `:${label}:` : strange);
    return {
      type: "paragraph",
      content: [
        ...(typeof label === "string" ? [words(`${label}: `)] : []),
        words(strange, strange),
      ],
    };
  };
  return blocks.map(quiet);
}
