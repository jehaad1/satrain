import type { SatrainEditor } from "@satrain/core";
import { createContext, useContext } from "react";
import type { DatabaseAdapter, RowPosition } from "../adapter.ts";
import type { CellValue, DatabaseSchema, Field, FieldId, View } from "../model.ts";
import type { DatabaseHistory } from "../undo.ts";
import type { ValueContext } from "../values.ts";
import type { ViewOverlay } from "../view/model.ts";
import type { Saves } from "../view/saves.ts";
import type { ResolvedCapabilities } from "./capabilities.ts";
import type { TitleCache } from "./hooks.ts";
import type { Attachments } from "./use-attach.ts";

/** Resolve a user id to a display name (people fields, created-by). */
export type UserLookup = (
  id: string,
) => { readonly name: string; readonly avatarUrl?: string } | undefined;

/** Everything the views share (one provider per mounted database). */
export interface DatabaseUI {
  readonly editor: SatrainEditor;
  readonly adapter: DatabaseAdapter;
  readonly databaseId: string;
  readonly schema: DatabaseSchema;
  /** The active view with the viewer's unsaved edits applied. */
  readonly view: View;
  /** The active view as saved. */
  readonly savedView: View;
  readonly fields: readonly Field[];
  readonly fieldMap: ReadonlyMap<string, Field>;
  /** Locale + clock + computed formulas of the loaded rows. */
  readonly ctx: ValueContext;
  readonly history: DatabaseHistory;
  /** A drop: a new value and a new place in one step, shown at once. */
  /** Send files into a cell. */
  readonly attach: Attachments;
  readonly placeRow: Saves["place"];
  /** Titles of linked rows (relation cells). */
  readonly titles: TitleCache;
  readonly overlay: ViewOverlay;
  readonly setOverlay: (next: ViewOverlay) => void;
  /** Change the view: saved when the viewer may edit views, otherwise kept as a private draft. */
  readonly editView: (next: View) => void;
  readonly can: (action: Parameters<DatabaseAdapter["can"]>[0]) => boolean;
  readonly t: SatrainEditor["t"]["t"];
  readonly dir: "ltr" | "rtl";
  readonly announce: (message: string) => void;
  /** Say something in the database itself for a moment (it is read out too). */
  readonly tell: (message: string) => void;
  /** Where things that float over the page belong (`null` before the editor is in the page). */
  readonly overlayHost: () => HTMLElement | null;
  /** Open a row: the host's page, or the built-in one beside the view. */
  readonly onOpenRow: (rowId: string) => void;
  /** The host opens rows itself: a press on an event goes straight there. */
  readonly hostPage: boolean;
  readonly users: UserLookup | undefined;
  /** A just-created row the views should focus (and start editing) once it appears. */
  readonly pendingRow: string | null;
  readonly setPendingRow: (id: string | null) => void;
  /** Make one row and start on its name; does nothing while the last one is still on its way. */
  readonly startRow: (values?: Readonly<Record<string, CellValue>>, at?: RowPosition) => void;
  /** What a view adds to a row made with the New button (a calendar: the day), set by the view that is shown. */
  readonly placeNew: { current: (() => Readonly<Record<string, CellValue>>) | null };
  /** Give the focus to a row, an event or a column, also when it is drawn a moment later. */
  readonly focusItem: (id: string) => void;
  /** What a row made in this view starts with (its filter would hide an empty one). */
  readonly starters: Readonly<Record<string, CellValue>>;
  /** Switch the active view (stored on the block, not in the document history). */
  readonly selectView: (id: string) => void;
  /** The database is read-only for this viewer. */
  readonly readOnly: boolean;
  /** Direct-manipulation switches, already combined with permissions. */
  /** The field somebody just added here: the table brings its column into sight. */
  readonly addedField: { current: FieldId | null };
  readonly cap: ResolvedCapabilities;
}

/** @internal */
export const DatabaseUIContext: React.Context<DatabaseUI | null> = createContext<DatabaseUI | null>(
  null,
);

/** The shared database UI state (throws outside `<DatabaseView>`). */
export function useDatabaseUI(): DatabaseUI {
  const ui = useContext(DatabaseUIContext);
  if (!ui)
    throw new Error("Database components must render inside <DatabaseView> or <DatabaseBlocks>.");
  return ui;
}
