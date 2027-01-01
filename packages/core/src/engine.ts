// What packages that work inside the engine build on: moving blocks in a ProseMirror state, and the parts of a sync
// adapter. An app needs none of it. ProseMirror's own types appear here, and only here and in `createKernelExtension`.
export * from "./placement/index.ts";
export { sharedMark } from "./sync/clean.ts";
export type { LetterIds } from "./sync/letter-ids.ts";
export { createMemoryAuthority, type MemoryAuthority } from "./sync/memory-authority.ts";
export { classifyOtFailure, type OtFailureKind, REMOTE_META } from "./sync/ot-client.ts";
export {
  createRepairs,
  type RepairOptions,
  type RepairParts,
  type Repairs,
} from "./sync/repairs.ts";
export {
  applyShared,
  keepSelection,
  type SharedNode,
  sharedNode,
} from "./sync/shared-doc.ts";
export { letterIdsOf } from "./sync/undo-letters.ts";
