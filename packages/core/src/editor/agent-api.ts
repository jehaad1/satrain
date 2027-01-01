import { applyOperationsToState, blockHash } from "../agent/apply.ts";
import { documentJsonSchema, operationSchemas } from "../agent/json-schema.ts";
import { redactNode, takeTokens } from "../agent/keep.ts";
import { buildManifest, manifestToPrompt } from "../agent/manifest.ts";
import { readRange, writeRange } from "../agent/range.ts";
import type { ApplyReport, SerializedBlock } from "../agent/types.ts";
import { type BlockId, isBlockId } from "../ids/generate.ts";
import type { JSONObject } from "../internal/json.ts";
import type { ContentEngine } from "../io/content-engine.ts";
import { closeHistory, type Kernel } from "../kernel/index.ts";
import { askForEmbeds } from "../policy/embeds.ts";
import type { PolicyGuard } from "../policy/policy.ts";
import { indexOf } from "./blocks-ops.ts";
import type { Compiled } from "./compile.ts";
import { type GuardState, lastRefusal, SOURCE_META } from "./mode-guard.ts";
import type { SatrainEditor } from "./types.ts";

/** Dependencies of the agent surface. */
export interface AgentDeps {
  readonly kernel: Kernel;
  readonly compiled: Compiled;
  readonly engine: ContentEngine;
  readonly guard: GuardState;
  readonly policy: PolicyGuard;
  editable(): boolean;
  readonly presetId: string;
}

/** Lines for a code block: a model likes to put its own fence around them. */
const codeOf = (text: string): string =>
  /^\s*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n?\1\s*$/.exec(text)?.[2] ?? text.replace(/^\n+|\n+$/g, "");

/** `editor.agent`: manifest, schemas and the atomic operation executor. */
export function createAgentApi(deps: AgentDeps): SatrainEditor["agent"] {
  const { kernel, compiled } = deps;
  const parse = (markdown: string): readonly JSONObject[] => {
    const content = deps.engine.load(markdown, "markdown").json["content"];
    return Array.isArray(content) ? (content as JSONObject[]) : []; // as-ok: normalized JSON
  };
  return {
    manifest: () => buildManifest(compiled, deps.presetId),
    prompt: (purpose) => manifestToPrompt(buildManifest(compiled, deps.presetId), purpose),
    documentSchema: () => documentJsonSchema(compiled),
    operationSchemas: () => operationSchemas(),
    blockHash: (id) => {
      const entry = indexOf(kernel.state.doc).get(id);
      return entry ? blockHash(entry.node) : null;
    },
    parseMarkdown: (markdown, options) =>
      takeTokens(parse(markdown), options?.kept ?? [], kernel.state.schema, false),
    serializeRange: (range, options) =>
      readRange(
        kernel.state.doc,
        range,
        (content) => deps.engine.toMarkdown({ type: "doc", content: [...content] }).output.trim(),
        options?.redact,
      ),
    replaceRange(range, markdown, options) {
      const none = (message: string): ApplyReport => ({
        applied: 0,
        created: [],
        replaced: 0,
        committed: false,
        errors: [{ index: 0, op: "replaceRange", code: "E_INVALID_ARGUMENT", message }],
      });
      if (!deps.editable()) return none(`Mode "${deps.guard.mode}" does not allow edits.`);
      if (markdown.trim() === "") return none("Nothing to insert.");
      const blocks = parse(markdown);
      if (blocks.length === 0) return none("Nothing to insert.");
      const tr = kernel.state.tr;
      try {
        const at = readRange(tr.doc, range, () => "");
        if (at.shape === "code") tr.insertText(codeOf(markdown), at.from, at.to);
        else writeRange(tr, at, takeTokens(blocks, options?.kept ?? [], tr.doc.type.schema, true));
      } catch (error) {
        return none(error instanceof Error ? error.message : "The replacement does not fit here.");
      }
      askForEmbeds(tr, deps.policy).setMeta(SOURCE_META, "agent");
      if (options?.history === "join") tr.setMeta("appendedTransaction", kernel.state.tr);
      else closeHistory(tr);
      if (!kernel.dispatch(tr))
        return none("The change was vetoed by a transaction guard (mode or limits).");
      return { applied: 1, created: [], replaced: 0, committed: true, errors: [] };
    },
    serializeBlocks(options) {
      const out: SerializedBlock[] = [];
      kernel.state.doc.forEach((node, offset) => {
        const id = node.attrs["id"];
        if (typeof id !== "string" || !isBlockId(id)) return;
        const { redact } = options ?? {};
        const own = redact ? redactNode(node, redact) : node.toJSON();
        const json = { type: "doc", content: [own] } as JSONObject; // as-ok: node JSON
        out.push({
          id: id as BlockId, // as-ok: validated by isBlockId
          type: node.type.name,
          markdown: deps.engine.toMarkdown(json).output.trim(),
          hash: blockHash(node),
          from: offset,
          to: offset + node.nodeSize,
        });
      });
      return out;
    },
    applyOperations(operations, options) {
      if (!deps.editable()) {
        return {
          applied: 0,
          created: [],
          replaced: 0,
          committed: false,
          errors: [
            {
              index: 0,
              op: "*",
              code: "E_POLICY",
              message: `Mode "${deps.guard.mode}" does not allow edits.`,
            },
          ],
        };
      }
      const { tr, report } = applyOperationsToState(
        kernel.state,
        operations,
        { engine: deps.engine, newId: compiled.newId },
        options,
      );
      if (tr && !options?.dryRun) {
        askForEmbeds(tr, deps.policy).setMeta(SOURCE_META, "agent");
        // A run's later calls merge into the first one's undo step (prosemirror-history treats `appendedTransaction` as "same group").
        if (options?.history === "join") tr.setMeta("appendedTransaction", kernel.state.tr);
        else closeHistory(tr);
        deps.guard.refused = null;
        if (!kernel.dispatch(tr)) {
          const limit = lastRefusal(deps.guard);
          return {
            applied: 0,
            created: [],
            replaced: 0,
            committed: false,
            errors: [
              {
                index: 0,
                op: "*",
                // EC-LIM-03: a content limit is reported as such (same code as the host's `notice`), not as a generic veto.
                code: limit ? "E_LIMIT" : "E_POLICY",
                message: limit
                  ? `The change would exceed the ${limit.kind} limit (${limit.max}).`
                  : "The change was vetoed by a transaction guard (mode or limits).",
              },
            ],
          };
        }
      }
      return report;
    },
  };
}
