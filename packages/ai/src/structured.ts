import type { JSONSchema } from "./protocol.ts";
import { validateArgs } from "./validate.ts";

/** An answer that should be JSON, read and checked. */
export type Structured =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly problems: readonly string[] };

/** Read JSON the way models write it: alone, in a fence, or with words around it. */
export function readStructured(text: string, schema: JSONSchema): Structured {
  const candidates = [
    text.trim(),
    /```(?:json)?\s*\n([\s\S]*?)\n?```/i.exec(text)?.[1],
    /[{[][\s\S]*[}\]]/.exec(text)?.[0],
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const value: unknown = JSON.parse(candidate);
      const problems = validateArgs(schema, value);
      return problems.length === 0 ? { ok: true, value } : { ok: false, problems };
    } catch {
      // the next way to read it
    }
  }
  return { ok: false, problems: ["The answer is not JSON."] };
}

/** What a model is told about the shape of its answer (providers that enforce a schema get it as well). */
export const structuredRule = (schema: JSONSchema): string =>
  `Answer with ONLY one JSON value that fits this JSON Schema, no other words and no fence:\n${JSON.stringify(schema)}`;
