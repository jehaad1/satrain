import type { Store } from "@satrain/core";
import type {
  CellValue,
  DatabaseSchema,
  Row,
  RowId,
  RowPage,
  RowQuery,
  SchemaOp,
  View,
  ViewId,
} from "./model.ts";

/** State of a schema subscription. */
export type SchemaState = DatabaseSchema | "loading" | "notFound";

/** Where to put a row: next to another row (omit both = the end). */
export interface RowPosition {
  readonly before?: RowId;
  readonly after?: RowId;
}

/** What `can()` is asked about. */
export type DatabaseAction = "createRow" | "updateRow" | "deleteRow" | "editSchema" | "editView";

/** Template for `createDatabase`. */
export type DatabaseTemplate = "tasks" | "crm" | "blank";

/**
 * The host's database: async, reactive, JSON-safe. Rows live in the host's store (Convex, SQL, …);
 * the editor only holds a reference (`databaseId`). Implementations enforce permissions: the UI calls `can()` only to
 * hide controls.
 */
export interface DatabaseAdapter {
  /** Fields and views of a database (reactive). */
  schema(databaseId: string): Store<SchemaState>;
  /** Every row is at hand (memory, the document): views ask for all of them, so the scroll bar tells the truth at once. */
  readonly holdsAllRows?: boolean;
  /** One page of rows for a query (reactive: updates when matching rows change). */
  rows(databaseId: string, query: RowQuery): Store<RowPage | "loading">;
  /**
   * Set while the database or its rows cannot be loaded (no network, a server that does not answer): a function that
   * tries again, which the person is offered. `null` when all is well. Rows that are there stay on the screen.
   */
  failed?(databaseId: string): Store<(() => void) | null>;
  createRow(
    databaseId: string,
    values?: Readonly<Record<string, CellValue>>,
    at?: RowPosition,
  ): Promise<RowId>;
  updateRow(rowId: RowId, patch: Readonly<Record<string, CellValue>>): Promise<void>;
  deleteRows(rowIds: readonly RowId[]): Promise<void>;
  moveRow(rowId: RowId, at: RowPosition): Promise<void>;
  updateSchema(databaseId: string, ops: readonly SchemaOp[]): Promise<void>;
  saveView(databaseId: string, view: View): Promise<void>;
  deleteView(databaseId: string, id: ViewId): Promise<void>;
  /** Slash `/database`: create a database (and return its id). */
  createDatabase?(init: {
    readonly name: string;
    readonly template?: DatabaseTemplate;
    /** The view the person asked for (`/board`): a blank database starts with it. */
    readonly view?: View["type"];
  }): Promise<string>;
  /** "Duplicate with data". */
  duplicateDatabase?(databaseId: string): Promise<string>;
  /** Re-insert rows with their original ids and order (database undo of a delete). */
  restoreRows?(databaseId: string, rows: readonly Row[]): Promise<void>;
  /** Display titles of rows of `databaseId` (relation cells); rows that do not exist are omitted. */
  titles?(databaseId: string, rowIds: readonly RowId[]): Promise<Readonly<Record<RowId, string>>>;
  /** The databases a relation can point to (the field editor's target picker). */
  databases?(): Promise<readonly { readonly id: string; readonly name: string }[]>;
  can(action: DatabaseAction, databaseId?: string): boolean;
}
