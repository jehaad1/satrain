import { type KernelExtension, KernelExtensionBuilder, Plugin } from "../kernel/index.ts";
import type { PresenceUser } from "../sync/types.ts";
import { createPresenceOverlay } from "./overlay.ts";

/** Transaction meta: the presence list changed, look at it again (no document change). */
export const PRESENCE_META = "satrain:presence";

/**
 * Other people's carets for an editor without a sync adapter. Dispatch a transaction with {@link PRESENCE_META} when
 * the list changes. An editor with `sync.presence` draws them by itself.
 */
export function presenceExtension(
  users: () => readonly PresenceUser[],
  _dom: Document | null = null,
): KernelExtension {
  let overlay: ReturnType<typeof createPresenceOverlay> | null = null;
  return KernelExtensionBuilder.create({
    name: "satrainPresence",
    onTransaction({ transaction, appendedTransactions }) {
      overlay?.follow(transaction, ...appendedTransactions);
      if (transaction.getMeta(PRESENCE_META) === true) overlay?.setUsers(users());
    },
    addProseMirrorPlugins: () => [
      new Plugin({
        view(view) {
          overlay = createPresenceOverlay(view);
          overlay.setUsers(users());
          return {
            destroy() {
              overlay?.destroy();
              overlay = null;
            },
          };
        },
      }),
    ],
  });
}
