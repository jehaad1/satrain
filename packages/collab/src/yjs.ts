import {
  createKernelExtension,
  createStore,
  type JSONObject,
  type PresenceAdapter,
  SatrainError,
  type SyncAdapter,
  type SyncHost,
  type SyncStatus,
  type UserRef,
} from "@satrain/core";
import { createRepairs } from "@satrain/core/engine";
import { prosemirrorJSONToYXmlFragment } from "y-prosemirror";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { documentPlugin, HASHED_MARK } from "./binding.ts";
import { keepWriting } from "./keep-writing.ts";
import { yjsPresence } from "./presence.ts";
import { sharedSeed } from "./shared-seed.ts";
import type { Kinds } from "./words/blocks.ts";
import { joinCopies, KEEPING } from "./words/copies.ts";
import { cleansDeep } from "./words/deep.ts";
import { createNumbers } from "./words/numbers.ts";
import { createTwins } from "./words/twins.ts";

/**
 * The slice of a Yjs provider (y-websocket, Hocuspocus, PartyKit, …) the adapter needs. It listens to `sync` /
 * `synced` and `status`, and, from providers that have them, to `unsyncedChanges` (the server acknowledges: the
 * number is taken as it is) and `authenticationFailed` (the server refuses: the editor becomes read-only).
 */
export interface YProviderLike {
  readonly awareness?: Awareness;
  /** `true` once the initial state has been exchanged. */
  readonly synced?: boolean;
  on(event: string, listener: (...args: never[]) => void): void;
  off?(event: string, listener: (...args: never[]) => void): void;
}

/** Options of {@link yjsSync}. */
export interface YjsSyncOptions {
  readonly doc: Y.Doc;
  /** Name of the `Y.XmlFragment` that holds the document (default `"satrain"`). */
  readonly fragment?: string;
  readonly provider?: YProviderLike | null;
  /** Presence channel; defaults to the provider's awareness, or a local one. */
  readonly awareness?: Awareness;
  readonly user?: UserRef;
  /**
   * New-document seeding: ONLY the client that created the document id passes `creator: true`; it
   * seeds after the first sync, and only if the fragment is still empty. Everyone else waits for the content.
   */
  readonly seed?: {
    readonly creator: boolean;
    readonly content: () => JSONObject;
    /** Everyone has the same content: whoever is first writes it, and at the same moment it is still there once. */
    readonly shared?: boolean;
  };
  /**
   * Offline persistence (`yjsStorePersistence`, or `y-indexeddb`): `(doc) => ({ destroy, whenLoaded? })`. The adapter
   * seeds a new document only after `whenLoaded`, so a reload never seeds a second copy next to the stored one.
   */
  readonly persistence?: (doc: Y.Doc) => {
    destroy(): void;
    readonly whenLoaded?: Promise<unknown>;
  };
  /**
   * Yjs client ids of earlier sessions on this device. What they wrote offline is looked after like what is written
   * now, when somebody else moved or deleted its block in the meantime. `roomSync` keeps them by itself.
   */
  readonly own?: ReadonlySet<number>;
  /** Schema/library version advertised to peers; a peer with a HIGHER schema makes this client read-only. */
  readonly version?: { readonly schema: number; readonly lib?: string };
  /** Banner text when the server denies access (the editor becomes read-only; unsent changes stay in the document). */
  readonly deniedMessage?: string;
  /** Told when the editor could not put right what a merge broke. Without it the error goes to the page (`window.onerror`). */
  readonly onError?: (error: unknown) => void;
}

/** A Yjs adapter and its presence channel. */
export interface YjsSync extends SyncAdapter {
  readonly kind: "yjs";
  readonly presence: PresenceAdapter;
  readonly awareness: Awareness;
}

const SEEDED = "seeded";
const GONE = "Sync destroyed with changes pending.";

/**
 * Yjs sync: CRDT documents through any provider. Undo is the editor's own
 * and takes back only what this person did. The adapter never lets the id plugin assign ids inside remote transactions, and gates on the peers'
 * schema version.
 * @example
 * ```tsx
 * import { yjsSync } from "@satrain/collab";
 * import { Editor } from "@satrain/react";
 * import * as Y from "yjs";
 *
 * const sync = yjsSync({ doc: new Y.Doc() });
 * export const Page = () => <Editor preset="blocks" sync={sync} />;
 * ```
 */
export function yjsSync(options: YjsSyncOptions): YjsSync {
  const { doc } = options;
  const fragmentName = options.fragment ?? "satrain";
  const fragment = doc.getXmlFragment(fragmentName);
  const provider = options.provider ?? null;
  const cleanups: (() => void)[] = [cleansDeep(doc)];
  const awareness = options.awareness ?? provider?.awareness ?? ownAwareness(doc, cleanups);
  const status = createStore<SyncStatus>(
    provider && provider.synced !== true ? "connecting" : "synced",
  );
  const pending = createStore(0);
  const persistence = options.persistence?.(doc) ?? null;
  const presence = yjsPresence(awareness, options.user);
  let host: SyncHost | null = null;

  let denied: SatrainError | null = null;
  let destroyed = false;
  /** The provider counts what the server has not acknowledged; until it says so the adapter counts itself. */
  let acknowledges = false;

  // A provider without acknowledgements sends at once while it is connected: then nothing waits here. What is written
  // while the line is down waits for the next exchange of states. Without a provider nothing is ever pending.
  const onUpdate = (_u: Uint8Array, _origin: unknown, _doc: Y.Doc, tr: Y.Transaction): void => {
    if (!provider || acknowledges || !tr.local || status.getSnapshot() === "synced") return;
    pending.set(pending.getSnapshot() + 1);
  };
  doc.on("update", onUpdate);
  cleanups.push(() => doc.off("update", onUpdate));

  const markSynced = (): void => {
    if (denied) return;
    status.set("synced");
    if (!acknowledges) pending.set(0);
  };
  /** The server refused us: read-only, and say so. The document keeps what was not sent. */
  const deny = (reason: unknown): void => {
    if (denied) return;
    denied = new SatrainError("E_POLICY", "Sync was denied by the server.", {}, { cause: reason });
    status.set("error");
    if (host) host.lock(options.deniedMessage ?? host.t.t("sync.denied"));
    for (const w of [...waiters]) w();
  };
  /** Woken when the adapter is refused or destroyed: nothing will be sent any more. */
  const waiters = new Set<() => void>();
  if (provider) {
    const onSync = (isSynced?: boolean): void => {
      if (isSynced === false) return;
      markSynced();
      seedIfNeeded();
    };
    const onStatus = (event: { status?: string }): void => {
      if (denied) return;
      if (event?.status === "disconnected") status.set("offline");
      else if (event?.status === "connecting") status.set("connecting");
    };
    provider.on("sync", onSync as never); // as-ok: provider event signatures differ per library
    provider.on("synced", onSync as never);
    const onUnsynced = (event: number | { readonly number?: number }): void => {
      acknowledges = true;
      pending.set(Math.max(0, (typeof event === "number" ? event : event?.number) ?? 0));
    };
    provider.on("status", onStatus as never);
    provider.on("unsyncedChanges", onUnsynced as never);
    provider.on("authenticationFailed", deny as never);
    cleanups.push(() => {
      provider.off?.("unsyncedChanges", onUnsynced as never);
      provider.off?.("authenticationFailed", deny as never);
      provider.off?.("sync", onSync as never);
      provider.off?.("synced", onSync as never);
      provider.off?.("status", onStatus as never);
    });
  }

  function seedIfNeeded(): void {
    // Stored state first: seeding before it is applied would put the seed next to the persisted content (two copies).
    if (persistence?.whenLoaded !== undefined) void persistence.whenLoaded.then(seedNow);
    else seedNow();
  }

  function seedNow(): void {
    const seed = options.seed;
    if (!seed?.creator || !host || host.isDestroyed()) return;
    const meta = doc.getMap("satrain-meta");
    if (fragment.length > 0 || meta.get(SEEDED) === true) return;
    // Written straight into the shared fragment (not through the view): works before the editor is mounted, and the
    // binding renders it. The content passes the same normalizer as any load, so every block has its id.
    const schema = host.kernel.state.schema;
    const load = host.load;
    if (seed.shared) {
      const { json, client } = sharedSeed(() => load(seed.content()));
      const first = new Y.Doc();
      first.clientID = client;
      first.getMap("satrain-meta").set(SEEDED, true);
      prosemirrorJSONToYXmlFragment(schema, json, first.getXmlFragment(fragmentName));
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(first));
      first.destroy();
      return;
    }
    const json = load(seed.content());
    doc.transact(() => {
      meta.set(SEEDED, true);
      prosemirrorJSONToYXmlFragment(schema, json, fragment);
    });
  }

  /** The page has something in it that this editor cannot read: it shows what it can and writes nothing. */
  let isForeign = false;
  const foreign = (): void => {
    isForeign = true;
    host?.lock(host.t.t("sync.newerVersion"));
  };

  // Version gate: a peer on a NEWER schema means we must not write (it could corrupt their view / ours).
  const gate = (): void => {
    const mine = options.version?.schema;
    if (mine === undefined || !host) return;
    for (const [id, raw] of awareness.getStates()) {
      const theirs = (raw as { schemaVersion?: number }).schemaVersion;
      if (id !== awareness.clientID && typeof theirs === "number" && theirs > mine) {
        host.lock(host.t.t("sync.newerVersion"));
        return;
      }
    }
  };
  if (options.version) {
    awareness.setLocalStateField("schemaVersion", options.version.schema);
    awareness.setLocalStateField("libVersion", options.version.lib ?? "0");
    awareness.on("change", gate);
    cleanups.push(() => awareness.off("change", gate));
  }

  // My letters in a block that somebody else moves, converts or deletes at the same moment.
  let sentTo = Y.getState(doc.store, doc.clientID);
  const twins = createTwins(doc, doc.getMap("satrain-meta"), (gone) => words.deleting(gone));
  const numbers = createNumbers(twins);
  const typeOf = (
    name: string,
  ): SyncHost["kernel"]["state"]["schema"]["nodes"][string] | undefined =>
    host?.kernel.state.schema.nodes[name];
  const kinds: Kinds = {
    isInline: (name) => typeOf(name)?.isInline === true,
    isWhole(name) {
      const type = typeOf(name);
      // (A picture has a line for its caption, and is something without it.)
      const isPicture = type?.isTextblock === true && type.spec.draggable === true;
      return type?.isBlock === true && (type.isLeaf || isPicture);
    },
    allows(name, format) {
      const mark = host?.kernel.state.schema.marks[HASHED_MARK.exec(format)?.[1] ?? format];
      return !mark || typeOf(name)?.allowsMarkType(mark) !== false;
    },
    holds(line, thing) {
      const [into, type] = [typeOf(line), typeOf(thing)];
      return !into || !type || into.contentMatch.matchType(type) !== null;
    },
    wordsOf(thing) {
      // It is a copy that stands nowhere yet: `getAttributes` knows nothing of those.
      const attrs: Record<string, unknown> = Object.fromEntries(thing._prelimAttrs ?? []);
      const own: unknown = typeOf(thing.nodeName)?.spec["satrainText"];
      if (typeof own === "function") return String(own({ attrs }));
      return thing.nodeName === "hardBreak" ? "\n" : String(attrs["latex"] ?? "");
    },
  };
  /** Who else wrote for me. */
  const own = new Set(options.own);
  const words = keepWriting(doc, fragment, {
    kinds,
    copied: twins.hear,
    firstOf: twins.firstOf,
    whereNow: twins.whereNow,
    copiesOf: twins.copiesOf,
    twice: twins.twice,
    movers: twins.movers,
    heard: twins.heard,
    say: twins.say,
    unsent: () => (pending.getSnapshot() > 0 ? sentTo : null),
    meta: doc.getMap("satrain-meta"),
    here: () => new Set(awareness.getStates().keys()),
    onError: (cause) => {
      if (options.onError) options.onError(cause);
      else
        queueMicrotask(() => {
          throw cause;
        });
    },
    own,
  });
  cleanups.push(
    pending.subscribe(() => {
      if (pending.getSnapshot() === 0) sentTo = Y.getState(doc.store, doc.clientID);
    }),
    words.destroy,
  );

  // What somebody wrote just before they left may have reached me in a block I had removed.
  const onLeft = ({ removed }: { readonly removed: readonly number[] }): void => {
    if (removed.length > 0)
      queueMicrotask(() => {
        if (!destroyed) words.left();
      });
  };
  awareness.on("change", onLeft);
  cleanups.push(() => awareness.off("change", onLeft));

  // My place among the people here: the first one repairs what a merge broke.
  const repairs = createRepairs({
    onError: options.onError,
    turn: () => [...awareness.getStates().keys()].filter((id) => id < awareness.clientID).length,
    before: () => {
      const author = joinCopies(doc, fragment, words.gone, words.deleting, kinds, twins.say);
      if (author !== null) own.add(author);
      joinTwins();
    },
  });
  const joinTwins = (): void =>
    doc.transact((tr) => {
      tr.meta.set("addToHistory", false);
      twins.join(tr);
    }, KEEPING);
  // The same one every time: what is owed is a set, and a page that is only read would collect them.
  const onlyRepairs = (): void => undefined;
  const onMerge = (tr: Y.Transaction): void => {
    twins.hear(tr);
    if (twins.brings()) repairs.owe(onlyRepairs);
  };
  doc.on("beforeObserverCalls", onMerge);
  cleanups.push(() => doc.off("beforeObserverCalls", onMerge));

  const adapter: YjsSync = {
    kind: "yjs",
    capabilities: {
      remoteCarets: true,
      offline: persistence !== null,
      serverTransforms: false,
      undo: "pm",
    },
    initial: null,
    awareness,
    presence,
    status,
    pending,
    extensions: () => [
      createKernelExtension({
        name: "satrainYjs",
        priority: 50,
        repairs,
        plugins: () => [documentPlugin(fragment, repairs, words.deleting, numbers, foreign)],
      }),
    ],
    attach(h) {
      host = h;
      gate();
      if (isForeign) foreign();
      // Refused before the editor was there: tell it now.
      if (denied) {
        const { cause } = denied;
        denied = null;
        deny(cause);
        return;
      }
      if (!provider || provider.synced === true) seedIfNeeded();
    },
    flush() {
      return new Promise<void>((resolve, reject) => {
        const settle = (): void => {
          const gone = denied ?? (destroyed ? new SatrainError("E_ABORTED", GONE) : null);
          if (pending.getSnapshot() > 0 && !gone) return;
          off();
          waiters.delete(settle);
          if (pending.getSnapshot() === 0) resolve();
          else reject(gone);
        };
        const off = pending.subscribe(settle);
        waiters.add(settle);
        settle();
      });
    },
    destroy() {
      destroyed = true;
      for (const w of [...waiters]) w();
      presence.destroy?.();
      for (const c of cleanups.splice(0)) c();
      persistence?.destroy();
    },
  };
  return adapter;
}

/** The library never stops listening to the document, which may live longer than the editor: its ear is taken off here. */
function ownAwareness(doc: Y.Doc, cleanups: (() => void)[]): Awareness {
  const on = (name: "destroy", listen: () => void): void => {
    doc.on(name, listen);
    cleanups.push(() => doc.off(name, listen));
  };
  const awareness = new Awareness(Object.create(doc, { on: { value: on } }));
  awareness.doc = doc;
  cleanups.push(() => awareness.destroy());
  return awareness;
}
