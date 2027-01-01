// What `@satrain/core` exports about shortcuts.
export type { KeyChord, KeyDescriptor } from "./normalize.ts";
export { eventKey, normalizeKey, parseKey } from "./normalize.ts";
export type {
  KeyBinding,
  KeyConflict,
  KeymapRegistry,
  ShortcutOverrides,
} from "./registry.ts";
export { createKeymapRegistry } from "./registry.ts";
