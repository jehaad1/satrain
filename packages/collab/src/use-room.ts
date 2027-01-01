import { useMemo } from "react";
import { type RoomSync, type RoomSyncOptions, roomSync } from "./room.ts";

/**
 * {@link roomSync} for a component: another `room` or address gives another document. The editor that gets it closes it.
 * @example
 * ```tsx
 * import { useRoom } from "@satrain/collab";
 * import { Editor } from "@satrain/react";
 *
 * export function Page({ id }: { id: string }) {
 *   const sync = useRoom({ room: id, url: "wss://example.com/rooms" });
 *   return <Editor key={id} sync={sync} />;
 * }
 * ```
 * @since 0.1.0
 */
export function useRoom(options: RoomSyncOptions): RoomSync {
  const { room, url } = options;
  const address = typeof url === "string" ? url : url !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the other options are read once, when the room opens
  return useMemo(() => roomSync(options), [room, address]);
}
