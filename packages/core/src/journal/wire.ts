import type { Emitter } from "../events/emitter.ts";
import type { EventMap } from "../events/types.ts";
import type { Translator } from "../i18n/translator.ts";
import type { Clock } from "../internal/env.ts";
import type { JSONObject } from "../internal/json.ts";
import { type LazyChunk, lazyChunk } from "../internal/lazy-chunk.ts";
import type { KeyValueStore } from "../stores/types.ts";
import type { JournalOptions } from "./journal.ts";

/** The `journal` editor option. */
export interface JournalSettings {
  readonly store: KeyValueStore;
  /** Document identity (records are namespaced by it). */
  readonly docId: string;
  /** Idle time after the last change before a snapshot is written (default 2 000 ms). */
  readonly intervalMs?: number;
  /** Minimum time between two snapshots while typing continues (default 5 000 ms). */
  readonly minSnapshotMs?: number;
  readonly maxBytes?: number;
  readonly maxAgeDays?: number;
  /** Delta journaling of large documents (EC-STO-16/19); `false` keeps whole snapshots. See `JournalOptions.delta`. */
  readonly delta?: JournalOptions["delta"];
  /** Version of the saved document the editor content was loaded from (stored with each snapshot). */
  readonly baseVersion?: string;
}

/** Unsaved changes found in the journal when the editor started. */
export interface RecoveryInfo {
  readonly seq: number;
  /** Epoch ms of the snapshot. */
  readonly at: number;
  /** Number of top-level blocks in the snapshot. */
  readonly blocks: number;
}

/** `editor.recovery`: restore or discard unsaved changes found after a crash/reload. */
export interface RecoveryApi {
  /** Unsaved changes found at startup (`null` when none, or while the check is still running). */
  readonly pending: RecoveryInfo | null;
  /** Re-check the journal (the editor does this once automatically after `ready`). */
  check(): Promise<RecoveryInfo | null>;
  /** Replace the document with the snapshot (one undo step); resolves `false` when it cannot be applied. */
  restore(): Promise<boolean>;
  /** Forget the snapshots ("Dismiss"). Never touches the saved document. */
  discard(): Promise<void>;
  /** Write a snapshot now (e.g. before navigating away). */
  flush(): Promise<void>;
  /** True when the journal store failed and snapshots only live in memory. */
  readonly degraded: boolean;
}

/** Inputs of {@link createJournalSystem}. */
export interface JournalWiring {
  readonly settings: JournalSettings | undefined;
  readonly document: Document | null;
  readonly emitter: Emitter<EventMap>;
  readonly t: Translator;
  readonly clock: Clock;
  /** Current document JSON (lazy; only called when a snapshot is due). */
  readonly getJSON: () => JSONObject;
  /** Monotonic document-change counter: an editor whose document never changed must not write or clear anything. */
  readonly version: () => number;
  /** Replace the content with a recovered snapshot as one undo step. */
  readonly apply: (json: JSONObject) => boolean;
}

/** The document an editor was loaded with or has saved last: equal content has nothing to protect. */
export interface LoadedDocument {
  readonly json: JSONObject;
  readonly version: number;
}

/** What `system.ts` gives back. */
export interface JournalSystem {
  readonly recovery: RecoveryApi;
  readonly touch: () => void;
  readonly saved: (loaded: LoadedDocument) => void;
  /** Writes `last`, the document as it was when the editor went. */
  readonly dispose: (last: JSONObject) => void;
}

/** The journal's code: it comes when an editor with a `journal` starts, and never to a page without one. */
export const journalCode: LazyChunk<typeof import("./system.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./system.ts"),
);

/**
 * The journal of an editor. What happens before its code is here (edits, a save, the editor's end) is told to it when it
 * arrives. When it cannot be fetched the host is told, and the next edit asks again.
 */
export function createJournalSystem(w: JournalWiring): {
  readonly recovery: RecoveryApi;
  readonly touch: () => void;
  readonly saved: () => void;
  readonly dispose: () => void;
  readonly start: () => void;
} {
  const s = w.settings;
  let system: JournalSystem | null = null;
  let base: LoadedDocument | null = null;
  let last: JSONObject | null = null;
  let touched = false;
  let warned = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const loaded = (): LoadedDocument => ({ json: w.getJSON(), version: w.version() });
  const degraded = (): void => {
    if (!warned)
      w.emitter.emit("notice", {
        code: "journal.degraded",
        message: w.t.t("journal.degraded"),
        level: "warning",
      });
    warned = true;
  };
  const begin = (code: typeof import("./system.ts")): JournalSystem | null => {
    if (system || !s || !base) return system;
    system = code.openJournal(w, s, base, degraded);
    if (last) system.dispose(last);
    else if (touched) system.touch();
    return system;
  };
  const open = async (): Promise<JournalSystem | null> => {
    if (system || !s) return system;
    const code = journalCode.peek() ?? (await journalCode.load().catch(degraded));
    return code ? begin(code) : null;
  };

  return {
    recovery: {
      get pending() {
        return system?.recovery.pending ?? null;
      },
      get degraded() {
        return system ? system.recovery.degraded : warned;
      },
      check: async () => (await open())?.recovery.check() ?? null,
      restore: async () => (await open())?.recovery.restore() ?? false,
      discard: async () => (await open())?.recovery.discard(),
      flush: async () => (await open())?.recovery.flush(),
    },
    start: () => {
      if (!s) return;
      base = loaded();
      void open();
    },
    touch: () => {
      touched = true;
      system?.touch();
      if (system || !s) return;
      clearTimeout(retry);
      retry = setTimeout(open, s.intervalMs ?? 2000);
    },
    saved: () => {
      if (!s) return;
      const now = loaded();
      touched = false;
      base = now;
      void open().then((opened) => opened?.saved(now));
    },
    dispose: () => {
      if (!s || last) return;
      clearTimeout(retry);
      last = w.getJSON();
      if (system) system.dispose(last);
      else if (touched) void open();
    },
  };
}
