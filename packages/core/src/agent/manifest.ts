import type { Compiled } from "../editor/compile.ts";
import { CURRENT_SCHEMA_VERSION } from "../schema/constants.ts";
import type { EditorManifest, OperationName } from "./types.ts";

/** Operation names every editor supports. */
export const OPERATIONS: readonly OperationName[] = [
  "insert_blocks",
  "update_block",
  "delete_blocks",
  "move_blocks",
  "turn_into",
  "sort_blocks",
  "replace_text",
];

/** Describe the enabled features, nodes, marks, attributes, shortcuts and operations of an editor. */
export function buildManifest(compiled: Compiled, preset: string | null = null): EditorManifest {
  const attrDefaults = (
    specs: Readonly<Record<string, { spec: { attrs?: Record<string, { default?: unknown }> } }>>,
  ) =>
    Object.entries(specs).map(([name, type]) => ({
      name,
      attrs: Object.fromEntries(
        Object.entries(type.spec.attrs ?? {}).map(([k, v]) => [k, v.default ?? null]),
      ),
    }));
  return {
    name: "satrain",
    schemaVersion: CURRENT_SCHEMA_VERSION,
    preset,
    features: [...compiled.features.values()]
      .filter((f) => f.group !== "system" || f.agent !== undefined)
      .map((f) => ({
        id: f.id,
        group: f.group,
        description: f.agent?.description ?? null,
        nodes: f.nodes ?? [],
        marks: f.marks ?? [],
        attrs: f.agent?.attrs ?? {},
        markdown: f.agent?.markdown ?? null,
        shortcuts: Object.values(f.keymap ?? {}).flatMap((k) => k.keys),
      })),
    nodes: attrDefaults(compiled.schema.nodes).map((n) => {
      const type = compiled.schema.nodes[n.name];
      return {
        name: n.name,
        group: type?.spec.group ?? null,
        content: type?.spec.content ?? null,
        attrs: n.attrs,
      };
    }),
    marks: attrDefaults(compiled.schema.marks),
    operations: OPERATIONS,
    limits: { maxBlocks: compiled.limits.maxBlocks, maxDepth: compiled.limits.maxDepth },
  };
}

/** Parts that belong to another block or to the editor itself: nobody has to be told about them. */
const SILENT: readonly string[] = ["paragraph", "listItem", "comment"]; // module-state-ok: immutable list of names

/**
 * Render the manifest as a compact system-prompt fragment for LLMs. `"writing"` says how each block is written, and
 * leaves out ids, attributes and operations: for a model whose answer is Markdown and nothing else.
 */
export function manifestToPrompt(
  manifest: EditorManifest,
  purpose: "editing" | "writing" = "editing",
): string {
  const used = manifest.features.filter((f) => f.nodes.length + f.marks.length > 0);
  if (purpose === "writing") {
    const known = used.filter((f) => f.markdown !== null);
    const unknown = used.filter((f) => f.markdown === null && !SILENT.includes(f.id));
    return [
      "The page is written in Markdown. It has exactly these forms, each shown as it must be written:",
      ...known.map((f) => {
        const example = f.markdown ?? "";
        const name = (f.description ?? f.id).replace(/\.$/, "");
        return example.includes("\n")
          ? `- ${name}:\n${example.replace(/^(?=.)/gm, "    ")}`
          : `- ${name}: ${example}`;
      }),
      "The indent above is only for this list. Leave an empty line between two blocks. HTML tags are not understood: they would show up as text.",
      ...(unknown.length > 0
        ? [`Not possible here, never try to imitate it: ${unknown.map((f) => f.id).join(", ")}.`]
        : []),
    ].join("\n");
  }
  const lines: string[] = [
    `The document model has schema version ${manifest.schemaVersion}.`,
    "Blocks and marks you may use:",
  ];
  for (const f of used) {
    const parts = [...f.nodes.map((n) => `block \`${n}\``), ...f.marks.map((m) => `mark \`${m}\``)];
    const attrs = Object.entries(f.attrs).map(([k, v]) => `${k}: ${v}`);
    lines.push(
      `- ${parts.join(", ")}${f.description ? `: ${f.description}` : ""}${attrs.length ? ` (attrs: ${attrs.join("; ")})` : ""}${f.markdown ? ` Markdown: ${JSON.stringify(f.markdown)}` : ""}`,
    );
  }
  lines.push(
    "Where a tool takes Markdown, write blocks exactly as in these examples (the quotes and \\n are JSON). HTML tags are not understood.",
    `Operations: ${manifest.operations.join(", ")}. Every block has a stable \`id\`; address blocks by id, never by position.`,
  );
  return lines.join("\n");
}
