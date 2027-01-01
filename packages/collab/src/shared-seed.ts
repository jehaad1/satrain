import { hashJSON, type JSONObject } from "@satrain/core";

/**
 * The first content as every client would write it, letter for letter: ids the editor invented are replaced by counted
 * ones, so two people who open a new room at the same moment write one and the same change, not two copies.
 */
export function sharedSeed(load: () => JSONObject): {
  readonly json: JSONObject;
  readonly client: number;
} {
  const [one, two] = [load(), load()];
  let count = 0;
  const name = hashJSON(strip(one, two));
  const settle = (a: unknown, b: unknown): unknown => {
    if (typeof a === "string")
      return a === b ? a : hashJSON([name, count++]).padStart(12, "0").slice(-12);
    if (Array.isArray(a)) return a.map((x, i) => settle(x, Array.isArray(b) ? b[i] : undefined));
    if (typeof a !== "object" || a === null) return a;
    const other = (typeof b === "object" && b !== null ? b : {}) as Record<string, unknown>; // as-ok: narrowed here
    return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, settle(v, other[k])]));
  };
  const json = settle(one, two) as JSONObject; // as-ok: the shape of `one`
  // Another content is another author: two clients with different contents never claim the same change.
  return { json, client: Number.parseInt(name.slice(-6), 36) + 1 };
}

/** `a` without the strings that differ from `b`. */
function strip(a: unknown, b: unknown): unknown {
  if (typeof a === "string") return a === b ? a : "";
  if (Array.isArray(a)) return a.map((x, i) => strip(x, Array.isArray(b) ? b[i] : undefined));
  if (typeof a !== "object" || a === null) return a;
  const other = (typeof b === "object" && b !== null ? b : {}) as Record<string, unknown>; // as-ok: narrowed here
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, strip(v, other[k])]));
}
