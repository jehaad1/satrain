import type { JSONObject } from "../internal/json.ts";
import type { Kernel } from "../kernel/index.ts";
import type { SyncAdapter } from "../sync/types.ts";
import { activeStateOf } from "./active-state.ts";
import type { ActiveState, EditorOptions, SatrainEditor } from "./types.ts";

/**
 * Fold a sync adapter into the editor options: its extensions join the schema/plugins, history is removed when the
 * adapter owns undo, and the adapter's snapshot is the default content.
 */
export function withSync(options: EditorOptions): EditorOptions {
  const sync = options.sync;
  if (!sync) return options;
  const features =
    sync.capabilities.undo === "pm" ? options.features : { ...options.features, history: false };
  return {
    ...options,
    ...(features ? { features } : {}),
    extensions: [
      ...(options.extensions ?? []),
      ...sync.extensions(options.user ? { user: options.user } : {}),
    ],
    ...(options.content === undefined && sync.initial ? { content: sync.initial } : {}),
  };
}

/** Everything {@link createSyncLink} needs once the editor exists. */
export interface SyncWiring {
  readonly kernel: Kernel;
  readonly editor: SatrainEditor;
  readonly load: (json: JSONObject) => JSONObject;
  readonly notify: (message: string) => void;
}

/**
 * The editor's side of its sync adapter: hands the adapter its host (and starts publishing / drawing presence) when
 * `ensure()` runs, and destroys the adapter only if this editor attached it. React StrictMode builds a throw-away
 * twin of every editor that shares the adapter: with `syncAttach: "onMount"` the twin (never mounted) neither
 * attaches nor destroys it.
 */
export function createSyncLink(
  sync: SyncAdapter | undefined,
  wiring: SyncWiring,
): { ensure(): void; destroy(): void } {
  let attached = false;
  let stopPresence: (() => void) | null = null;
  return {
    ensure() {
      if (!sync || attached) return;
      attached = true;
      const { kernel, editor } = wiring;
      // The other people's carets are a chunk of their own: an editor for one person never needs it. Without it the
      // document is still shared.
      const { presence } = sync;
      if (presence)
        void import("../presence/wire.ts").then(
          (m) => {
            if (kernel.isDestroyed) return;
            stopPresence = m.attachPresence({
              presence,
              kernel,
              subscribe: (l) => editor.subscribe(l),
              isFocused: () => editor.isFocused,
            });
          },
          () => undefined,
        );
      sync.attach?.({
        kernel,
        subscribe: (l) => editor.subscribe(l),
        isDestroyed: () => kernel.isDestroyed,
        load: wiring.load,
        t: editor.t,
        lock(reason) {
          editor.setMode("readOnly");
          wiring.notify(reason);
        },
        setContent(json) {
          editor.setContent(json, { keepHistory: true });
        },
      });
    },
    destroy() {
      stopPresence?.();
      if (attached) sync?.destroy();
    },
  };
}

/** Toolbar state; an adapter that owns undo overrides `canUndo`/`canRedo`. */
export function activeStateWith(kernel: Kernel, sync: SyncAdapter | undefined): ActiveState {
  const base = activeStateOf(kernel);
  const own = sync?.undoState?.(kernel.state);
  return own ? { ...base, ...own } : base;
}
