import { type ComponentType, type Context, createContext } from "react";

/**
 * The built-in databases, for every editor below. The `@satrain/react` entry provides them; the lean and profile entries
 * do not: a page there mounts `<DatabaseBlocks>` from `@satrain/database` itself.
 */
export const DatabasesContext: Context<ComponentType | null> = createContext<ComponentType | null>(
  null,
);
