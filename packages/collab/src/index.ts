/** Package version marker (kept in sync by Changesets). */
export const VERSION: string = "0.1.0";

export {
  type YjsCommentStore,
  type YjsCommentStoreOptions,
  yjsCommentStore,
} from "./comment-store.ts";
export {
  type ConvexSyncApi,
  type ConvexSyncOptions,
  convexSync,
  createConvexTransport,
  EMPTY_SATRAIN_DOC,
} from "./convex.ts";
export {
  type YjsPersistence,
  type YjsStorePersistenceOptions,
  yjsStorePersistence,
} from "./persistence.ts";
export { colorFor, yjsPresence } from "./presence.ts";
export {
  type PresenceRecord,
  type PresenceTransport,
  type TransportPresenceOptions,
  transportPresence,
} from "./presence-transport.ts";
export { type RoomSync, type RoomSyncOptions, roomSync } from "./room.ts";
export {
  createRoomProvider,
  type RoomProvider,
  type RoomProviderOptions,
} from "./room-provider.ts";
export { useRoom } from "./use-room.ts";
export { type YjsSync, type YjsSyncOptions, type YProviderLike, yjsSync } from "./yjs.ts";
