import { FORCE_META, SOURCE_META } from "../editor/mode-guard.ts";
import { SatrainError } from "../internal/errors.ts";
import type { JSONObject } from "../internal/json.ts";
import { isRecord } from "../internal/json.ts";
import { leafText } from "../io/text.ts";
import {
  collab,
  type EditorState,
  getVersion,
  type ProseNode,
  receiveSteps,
  Step,
  sendableSteps,
  type Transaction,
} from "../kernel/index.ts";
import { createKernelExtension } from "./adapter-kit.ts";
import { carriesBlocks, mayDeleteBlocks, meetsFormat } from "./block-steps.ts";
import { cleanStep } from "./clean.ts";
import { eachOnce } from "./each-once.ts";
import { restoreLostEdits } from "./keep-edits.ts";
import { createRepairs } from "./repairs.ts";
import { applyShared, keepSelection } from "./shared-doc.ts";
import {
  createStore,
  type SyncAdapter,
  type SyncHost,
  type SyncStatus,
  type UserRef,
} from "./types.ts";

/** Meta key marking a transaction that came from another client (the id plugin never assigns ids in it). */
export const REMOTE_META = "satrain:remote";

/** The server side of operational-transform sync: a linear, authoritative step log. */
export interface OtTransport {
  /** The document at the latest version. */
  load(): Promise<{ readonly doc: JSONObject; readonly version: number }>;
  /** Submit steps made on top of `version`; `accepted: false` means the client is behind and must pull first. */
  submit(
    version: number,
    steps: readonly JSONObject[],
    clientId: string,
  ): Promise<{ readonly accepted: boolean }>;
  /** Every step after `version`, with the client that made each. */
  pull(
    version: number,
  ): Promise<{ readonly steps: readonly JSONObject[]; readonly clientIds: readonly string[] }>;
  /** Be told when another client committed (a push channel, or a poll). */
  subscribe(onChange: () => void): () => void;
}

/** How a failed request is treated: try again later, or the server refused us for good (permission, schema). */
export type OtFailureKind = "retry" | "denied";

/**
 * Default classification: HTTP 401/403 or a `forbidden` / `unauthorized` / `permission` / `E_POLICY` code means the
 * server will keep refusing, so retrying is pointless (and would hammer it); everything else (network, 429, 5xx) is retried.
 */
export function classifyOtFailure(error: unknown): OtFailureKind {
  const status = isRecord(error) && typeof error["status"] === "number" ? error["status"] : 0;
  const code = isRecord(error) && typeof error["code"] === "string" ? error["code"] : "";
  return status === 401 ||
    status === 403 ||
    /^(forbidden|unauthori[sz]ed|permission|E_POLICY)/i.test(code)
    ? "denied"
    : "retry";
}

/** Options of {@link openOtSync}. */
export interface OtSyncOptions {
  readonly transport: OtTransport;
  /** Unique per editor instance (two tabs of one user are two clients). */
  readonly clientId?: string;
  readonly user?: UserRef;
  /** Backoff between retries after a failure (ms; default 250 → 5000, doubling, with jitter). */
  readonly retryMs?: { readonly min: number; readonly max: number };
  /** Random source for the backoff jitter (inject a fixed one in tests). Default `Math.random`. */
  readonly random?: () => number;
  /**
   * Consecutive server-reported failures (errors carrying an HTTP `status`: 429, 5xx) before the status becomes
   * `"error"`; it keeps retrying at the slowest rate. A network that is simply down stays `"offline"`. Default 5.
   */
  readonly errorAfter?: number;
  /** A failure shows `"offline"` only after this long without recovering, so a flapping connection does not flicker. Default 1500. */
  readonly offlineAfterMs?: number;
  /** Decide whether a failure is worth retrying (default {@link classifyOtFailure}). */
  readonly classify?: (error: unknown) => OtFailureKind;
  /** Problems the status cannot express: access denied, a stored change that cannot be read (`E_SCHEMA`), a second editor on this adapter, unsynced steps at destroy. */
  readonly onError?: (error: unknown) => void;
  /** Subscribe to "the page woke up" (tab visible, back online, bfcache restore) and call `resync`; returns the unsubscribe. */
  readonly wake?: (resync: () => void) => () => void;
  /** Banner text when the server denies access, in place of the `sync.denied` message (the editor becomes read-only; unsent changes stay in the document). */
  readonly deniedMessage?: string;
}

/** An OT adapter plus the snapshot it loaded. */
export interface OtSync extends SyncAdapter {
  readonly kind: "ot";
  readonly initial: JSONObject;
  readonly clientId: string;
  /** Version of the last step this client has applied. */
  readonly version: number;
  /** Try now (a "Retry" button): resets the backoff. Does nothing after access was denied. */
  retryNow(): void;
}

/** The outcome of `tr` in the fewest steps, with everything it tells the plugins but the way it got there. */
function asOneChange(tr: Transaction, state: EditorState): Transaction {
  const out = applyShared(state.tr, tr.doc.content.content);
  const { meta } = tr as unknown as { meta: Readonly<Record<string, unknown>> }; // as-ok: engine-internal record
  for (const [key, value] of Object.entries(meta)) if (key !== "rebased") out.setMeta(key, value);
  return keepSelection(out, state);
}

/** A change that cannot be read is asked for twice: the first answer may have been broken on its way. */
const TRIES_TO_READ = 2;
/** A change that was read, but that a plugin does not let onto the page. */
const TRIES_TO_SHOW = 5;

const randomClientId = (): string =>
  `c${(Date.now() % 1e9).toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** The document after a step; `null` when it does not fit. */
const stepped = (doc: ProseNode | null, step: Step): ProseNode | null => {
  try {
    return doc && step.apply(doc).doc;
  } catch {
    return null;
  }
};

/** Is everything that is stored on the page, each thing at its place? */
const isWhole = (
  schema: ProseNode["type"]["schema"],
  stored: JSONObject,
  page: ProseNode,
): boolean => {
  try {
    return schema.nodeFromJSON(stored).content.size === page.content.size;
  } catch {
    return false;
  }
};

/**
 * Connect to an OT authority (Convex component, in-memory reference, your own server) and return an adapter.
 * The editor is created AFTER this resolves: `createEditor({ sync, content: sync.initial })`.
 *
 * Protocol (single in-flight request, the `prosemirror-collab` guide): send unconfirmed steps; whether accepted or
 * not, pull everything after our version and rebase; repeat while local steps remain. Own steps come back through
 * `pull` and are recognized by `clientId`, so confirmation and remote application are one code path.
 */
export async function openOtSync(options: OtSyncOptions): Promise<OtSync> {
  const { transport } = options;
  const clientId = options.clientId ?? randomClientId();
  const loaded = await transport.load();
  const status = createStore<SyncStatus>("connecting");
  const pending = createStore(0);
  let host: SyncHost | null = null;
  let version = loaded.version;
  /** The document at `version`; `null` when it is not known (edits made before the first exchange). */
  let confirmed: ProseNode | null = null;
  let running = false;
  let again = false;
  let destroyed = false;
  let retry = options.retryMs?.min ?? 250;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let offlineTimer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  let denied: SatrainError | null = null;
  /**
   * A change that came from the server and did not get onto the page: at which version, how often in a row it could not
   * be read, how often it could and a plugin threw, and why the last time.
   */
  let stuck: {
    readonly at: number;
    readonly unread: number;
    readonly unshown: number;
    readonly cause: unknown;
  } | null = null;
  let isRead = false;
  const random = options.random ?? Math.random;
  const classify = options.classify ?? classifyOtFailure;
  let stopWake: (() => void) | null = null;
  const waiters: { resolve(): void; reject(e: Error): void }[] = [];
  let unsubscribeHost: (() => void) | null = null;
  let unsubscribeRemote: (() => void) | null = null;

  const countPending = (): number => {
    if (!host || host.isDestroyed()) return 0;
    return sendableSteps(host.kernel.state)?.steps.length ?? 0;
  };
  const settle = (): void => {
    const n = countPending();
    pending.set(n);
    if (n === 0) for (const w of waiters.splice(0)) w.resolve();
  };

  const applyRemote = (steps: readonly JSONObject[], clientIds: readonly string[]): void => {
    if (!host || host.isDestroyed() || steps.length === 0) return;
    isRead = false;
    const { kernel } = host;
    const before = kernel.state;
    const mine = sendableSteps(before)?.steps ?? [];
    if (clientIds.length < steps.length)
      throw new Error("The answer names no writer for a change.");
    const { schema } = before;
    let page = mine.length > 0 ? confirmed : before.doc;
    const ofOneAttribute = steps.some(({ stepType }) => /attr/i.test(String(stepType)));
    const parsed = steps.map((s, i) => {
      const clean = clientIds[i] === clientId ? s : cleanStep(schema, s, page);
      const step = Step.fromJSON(schema, clean);
      if (ofOneAttribute) page = stepped(page, step);
      return step;
    });
    const tr = receiveSteps(kernel.state, parsed, clientIds, clientId, leafText);
    isRead = true;
    // Only while something is unsent: the server's document is then not the editor's, and has to be followed. Our own
    // steps come back first (a submit is only accepted on top of everything before it): they are no news.
    const follow = (doc: ProseNode | null, some: readonly Step[]): ProseNode | null =>
      some.reduce(stepped, doc);
    const other = clientIds.findIndex((id) => id !== clientId);
    const own = other < 0 ? parsed.length : other;
    const base = follow(mine.length > 0 ? confirmed : null, parsed.slice(0, own));
    const theirs = follow(base, parsed.slice(own));
    tr.setMeta(REMOTE_META, true).setMeta(FORCE_META, true).setMeta(SOURCE_META, "remote");
    // A listener of the host can throw after the change is in. That is no answer of the server and no reason to ask
    // again: the rest is done, and the host is told.
    const dispatch = (change: Transaction): void => {
      const was = kernel.state;
      try {
        kernel.dispatch(change);
      } catch (cause) {
        if (kernel.state === was) throw cause;
        options.onError?.(cause);
      }
    };
    try {
      dispatch(keepSelection(tr, before));
    } catch {
      // Highlights cannot always be mapped through a rebase (the engine throws). The document is what counts: without
      // it this client would ask for the same steps for ever.
      dispatch(asOneChange(tr, before));
    }
    if (
      base &&
      theirs &&
      own < parsed.length &&
      ([...parsed, ...mine].some((s) => carriesBlocks(s) || mayDeleteBlocks(s)) ||
        meetsFormat(parsed.slice(own), mine.slice(own)))
    ) {
      // The change is in by now. A repair that fails must not keep this client from following the page of the server.
      const repaired = (repair: () => void): void => {
        try {
          repair();
        } catch (cause) {
          options.onError?.(cause);
        }
      };
      repaired(() => {
        const pages = { base, mine: before.doc, theirs };
        const repair = restoreLostEdits(before, tr.doc, kernel.state, pages);
        if (repair) dispatch(repair.setMeta(FORCE_META, true)); // a change of ours: it is sent like any other
      });
      repaired(() => {
        const last = kernel.state.tr;
        // (Those of mine that came back just now are in `base`.)
        eachOnce({ base, mine: mine.slice(own), theirs: parsed.slice(own), way: tr }, last);
        if (last.docChanged)
          dispatch(last.setMeta("addToHistory", false).setMeta(FORCE_META, true));
      });
    }
    // A listener may have written meanwhile. With nothing unsent before, the page of the server is what came in.
    confirmed = countPending() === 0 ? kernel.state.doc : mine.length > 0 ? theirs : tr.doc;
  };

  const step = async (): Promise<void> => {
    if (!host || host.isDestroyed()) return;
    const sendable = sendableSteps(host.kernel.state);
    if (sendable) {
      if (failures === 0) status.set("syncing"); // trying again is not saving: "offline" stays until it goes through
      await transport.submit(
        sendable.version,
        sendable.steps.map((s) => s.toJSON() as JSONObject),
        clientId,
      ); // as-ok: step JSON
    }
    const from = getVersion(host.kernel.state);
    const got = await transport.pull(from);
    if (host.isDestroyed()) return;
    try {
      applyRemote(got.steps, got.clientIds);
      stuck = null;
    } catch (cause) {
      const { unread, unshown } = stuck?.at === from ? stuck : { unread: 0, unshown: 0 };
      stuck = isRead
        ? { at: from, unread: 0, unshown: unshown + 1, cause }
        : { at: from, unread: unread + 1, unshown, cause };
      throw cause;
    }
    version = getVersion(host.kernel.state);
    // A filter of the host said no. It may say yes later; asking without a pause would not help.
    if (got.steps.length > 0 && version === from) throw new Error("The page refused a change.");
    if (countPending() > 0) again = true;
  };

  const clearOffline = (): void => {
    if (offlineTimer) clearTimeout(offlineTimer);
    offlineTimer = null;
  };
  /** Stop for good, make the editor read-only and say why; the document keeps unsent edits. */
  const stop = (error: SatrainError, why: string, told: unknown): void => {
    denied = error;
    clearOffline();
    if (timer) clearTimeout(timer);
    status.set("error");
    host?.lock(why);
    options.onError?.(told);
    for (const w of waiters.splice(0)) w.reject(error);
  };
  /** Retry-After style hint carried by the error (ms), bounded. */
  const hinted = (error: unknown): number => {
    const ms = isRecord(error) ? error["retryAfterMs"] : undefined;
    return typeof ms === "number" && ms > 0 ? Math.min(ms, 60_000) : 0;
  };

  /** A request failed: stop for good, or schedule the next attempt (status, jittered backoff, Retry-After). */
  const failed = (cause: unknown): void => {
    const isOurs = stuck !== null && stuck.cause === cause;
    // One broken answer is asked for again. A change that fails every time was made by a newer editor, or is broken
    // where it is stored: it would come for ever, so the sync stops.
    if (stuck && isOurs && (stuck.unread >= TRIES_TO_READ || stuck.unshown >= TRIES_TO_SHOW)) {
      const error = new SatrainError(
        "E_SCHEMA",
        "A stored change cannot be read.",
        { version: stuck.at },
        { cause },
      );
      stop(error, host?.t.t("sync.newerVersion") ?? "", error);
      return;
    }
    if (!isOurs && classify(cause) === "denied") {
      const error = new SatrainError("E_POLICY", "Sync was denied by the server.", {}, { cause });
      stop(error, options.deniedMessage ?? host?.t.t("sync.denied") ?? "", cause);
      return;
    }
    failures += 1;
    // Only failures the server reported (an HTTP status: 429, 5xx) escalate to "error"; a network that is simply down
    // stays "offline" however long it lasts, and the queue waits for it (EC-SYN-04).
    const serverSide = !isOurs && isRecord(cause) && typeof cause["status"] === "number";
    if (serverSide && failures >= (options.errorAfter ?? 5)) {
      clearOffline();
      status.set("error");
    } else if (!offlineTimer && status.getSnapshot() !== "offline") {
      const after = options.offlineAfterMs ?? 1500;
      if (after <= 0) status.set("offline");
      else
        offlineTimer = setTimeout(() => {
          offlineTimer = null;
          if (failures > 0 && status.getSnapshot() !== "error") status.set("offline");
        }, after);
    }
    // Equal jitter: half fixed, half random, so many clients that failed together do not retry together.
    const base = retry;
    retry = Math.min(options.retryMs?.max ?? 5000, retry * 2);
    const wait = Math.max(base / 2 + (random() * base) / 2, hinted(cause));
    if (!destroyed) timer = setTimeout(() => void pump(), wait);
  };

  const pump = async (): Promise<void> => {
    if (denied) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        try {
          await step();
          retry = options.retryMs?.min ?? 250;
          failures = 0;
          clearOffline();
          status.set(countPending() > 0 ? "syncing" : "synced");
        } catch (cause) {
          failed(cause);
          return;
        }
      } while (again && !destroyed);
    } finally {
      running = false;
      settle();
    }
  };

  const retryNow = (): void => {
    if (denied || destroyed) return;
    if (timer) clearTimeout(timer);
    timer = null;
    retry = options.retryMs?.min ?? 250;
    void pump();
  };

  const adapter: OtSync = {
    kind: "ot",
    capabilities: {
      remoteCarets: "approximate",
      offline: true,
      serverTransforms: true,
      undo: "pm",
    },
    initial: loaded.doc,
    clientId,
    get version() {
      return version;
    },
    extensions: () => [
      createKernelExtension({
        name: "satrainOtCollab",
        repairs: createRepairs({ idsAtOnce: true, onError: options.onError }),
        plugins: () => [collab({ version: loaded.version, clientID: clientId })],
      }),
    ],
    status,
    pending,
    attach(h) {
      // One adapter serves one editor: a second one would take over the host and the first editor's edits would never
      // be sent. Refuse it loudly instead (EC-SYN-11).
      if (host && host !== h && !host.isDestroyed()) {
        h.lock(h.t.t("sync.inUse"));
        options.onError?.(
          new SatrainError(
            "E_CONFLICT",
            "A sync adapter can serve only one editor: create one adapter per editor.",
          ),
        );
        return;
      }
      host = h;
      if (countPending() === 0) confirmed = h.kernel.state.doc;
      // Loading takes out what this editor does not know. Each place in the page would then be another one than on the
      // server, and what is written here would land there in a wrong line.
      if (!isWhole(h.kernel.state.schema, loaded.doc, h.kernel.state.doc)) {
        const error = new SatrainError("E_SCHEMA", "The stored document cannot be read in full.", {
          version,
          hint: "Give this editor every feature the document uses. Load a first document through the editor before you store it.",
        });
        stop(error, h.t.t("sync.newerVersion"), error);
        return;
      }
      unsubscribeHost = h.subscribe(() => {
        settle();
        if (countPending() > 0) void pump();
      });
      unsubscribeRemote = transport.subscribe(() => void pump());
      stopWake = options.wake?.(() => retryNow()) ?? null;
      void pump();
    },
    retryNow,
    flush() {
      if (denied) return Promise.reject(denied);
      if (countPending() === 0 && !running) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        waiters.push({ resolve, reject });
        if (status.getSnapshot() === "offline" || status.getSnapshot() === "error") retryNow();
      });
    },
    destroy() {
      destroyed = true;
      if (timer) clearTimeout(timer);
      clearOffline();
      stopWake?.();
      unsubscribeHost?.();
      unsubscribeRemote?.();
      const unsent = pending.getSnapshot();
      if (unsent > 0 && !denied)
        options.onError?.(
          new SatrainError("E_ABORTED", "Unsynced steps could not be flushed after destroy.", {
            pending: unsent,
          }),
        );
      for (const w of waiters.splice(0))
        w.reject(new SatrainError("E_ABORTED", "Sync destroyed with changes pending."));
    },
  };
  return adapter;
}
