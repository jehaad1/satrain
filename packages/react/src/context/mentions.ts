import type { SatrainEditor } from "@satrain/core";
import { createContext } from "react";
import type { MentionDirectories } from "../inline/inline-menu.tsx";

/** Whom and what `@` finds, for the editor and for everything that is written beside it (comments, nested editors). */
export interface MentionSource {
  /** The document it is about: without a directory of the host, the people in it and those who commented are offered. */
  readonly host: SatrainEditor;
  readonly directories: MentionDirectories | undefined;
  /** In a comment `@` calls somebody: people stand before the days. */
  readonly peopleFirst?: boolean;
}

/** Given by the outermost `<Editor>`. */
export const MentionsContext: React.Context<MentionSource | null> =
  createContext<MentionSource | null>(null);
