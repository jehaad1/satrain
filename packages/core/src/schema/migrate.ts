import type { JSONObject } from "../internal/json.ts";
import { isRecord } from "../internal/json.ts";
import { CURRENT_SCHEMA_VERSION } from "./constants.ts";
import type { Issue } from "./issues.ts";

/** How to treat documents written by a newer schema. */
export type AllowNewer = "readonly" | "preserve" | "refuse";

/** A pure document migration from version `n` to `n + 1`. */
export type Migration = (doc: JSONObject) => JSONObject;

/** Outcome of {@link migrateDoc}. */
export interface MigrationResult {
  readonly json: JSONObject;
  readonly from: number;
  readonly to: number;
  /** `failed`: a migration was missing or threw. `json` is the untouched original and nothing was migrated (EC-LOD-09). */
  readonly status: "current" | "migrated" | "newer" | "failed";
  readonly issues: readonly Issue[];
}

/** Registered migrations keyed by *source* version. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = Object.freeze({});

/**
 * Bring `input` up to the current schema version; newer documents are reported, never silently altered.
 * @example
 * ```tsx
 * import { migrateDoc } from "@satrain/core";
 *
 * const result = migrateDoc(doc);
 * ```
 */
export function migrateDoc(
  input: JSONObject,
  options: {
    readonly allowNewer?: AllowNewer;
    readonly migrations?: Readonly<Record<number, Migration>>;
  } = {},
): MigrationResult {
  const migrations = options.migrations ?? MIGRATIONS;
  const attrs = isRecord(input["attrs"]) ? input["attrs"] : {};
  const raw = attrs["schemaVersion"];
  // A document without an explicit version is current-format JSON.
  const from =
    typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw : CURRENT_SCHEMA_VERSION;
  if (from > CURRENT_SCHEMA_VERSION) {
    return {
      json: input,
      from,
      to: from,
      status: "newer",
      issues: [
        {
          severity: options.allowNewer === "refuse" ? "error" : "warn",
          code: "newer-schema",
          message: `Document schemaVersion ${from} is newer than supported ${CURRENT_SCHEMA_VERSION}; opening as ${options.allowNewer ?? "readonly"}.`,
          path: "/attrs/schemaVersion",
        },
      ],
    };
  }
  let json = input;
  const issues: Issue[] = [];
  for (let v = from; v < CURRENT_SCHEMA_VERSION; v++) {
    const step = migrations[v];
    if (!step) {
      issues.push({
        severity: "error",
        code: "missing-migration",
        message: `No migration from v${v}.`,
        path: "",
      });
      return { json: input, from, to: from, status: "failed", issues };
    }
    try {
      json = step(json);
    } catch (error) {
      // EC-LOD-09: a throwing migration never takes the host down or rewrites the document — the original JSON comes back
      // untouched with an error, and the editor opens it read-only.
      return {
        json: input,
        from,
        to: from,
        status: "failed",
        issues: [
          {
            severity: "error",
            code: "migration-failed",
            message: `Migration v${v} → v${v + 1} failed (${error instanceof Error ? error.message : "unknown error"}); the document is unchanged and read-only.`,
            path: "",
          },
        ],
      };
    }
  }
  if (from < CURRENT_SCHEMA_VERSION) {
    issues.push({
      severity: "info",
      code: "migrated",
      message: `Migrated v${from} → v${CURRENT_SCHEMA_VERSION}.`,
      path: "",
    });
  }
  return {
    json,
    from,
    to: CURRENT_SCHEMA_VERSION,
    status: from < CURRENT_SCHEMA_VERSION ? "migrated" : "current",
    issues,
  };
}
