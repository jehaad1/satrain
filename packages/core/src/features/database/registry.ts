import { createHostSet } from "../../internal/host-set.ts";
import type { DatabaseContent } from "./content.ts";

/** Attributes of a `database` block: a reference to a database, and its rows when it has no other home. */
export interface DatabaseRefAttrs {
  readonly id: string | null;
  readonly databaseId: string | null;
  /** The database itself, for one that is kept in the document (no adapter). `null` = the rows live with the host. */
  readonly data?: DatabaseContent | null;
  /** Active view (`null` = the database's first view). */
  readonly viewId: string | null;
  /** Fixed block height in px (`null` = grow with the content up to the view's own limit). */
  readonly height: number | null;
  /** Show the database title above the views (`null` = yes). */
  readonly showTitle: boolean | null;
}

/** The view kinds a slash preset can start with. */
export type DatabaseViewKind =
  | "table"
  | "board"
  | "list"
  | "gallery"
  | "calendar"
  | "timeline"
  | "chart";

/** What `/database` asks the host to create. */
export interface DatabaseCreateInit {
  readonly template?: "tasks" | "crm" | "blank";
  /** Open on this view type (`/board` → a board). */
  readonly view?: DatabaseViewKind;
}

/** What the host's adapter answers. */
export interface DatabaseCreated {
  readonly databaseId: string;
  readonly viewId?: string | null;
}

/** Installed by the UI layer (`<DatabaseBlocks adapter>`): how new databases are made. */
export interface DatabaseProvider {
  create(init: DatabaseCreateInit): Promise<DatabaseCreated>;
}

/** One mounted database block: the host element the views render into, plus its protocol hooks. */
export interface DatabaseHost {
  readonly id: string;
  readonly element: HTMLElement;
  attrs(): DatabaseRefAttrs;
  /** Change the active view / height / title flag / stored rows. Not an undo step: the database has its own history. */
  setAttrs(patch: Partial<Omit<DatabaseRefAttrs, "id">>): void;
  /** Node-select the block in the page (`Esc` from the grid). */
  select(): void;
  /** Hand the caret to the page just before / after the block (arrow keys at the grid edges). */
  focusParent(where: "before" | "after"): void;
  /** Delete the block ("Database unavailable → Remove block"). */
  remove(): void;
  readonly editable: boolean;
  readonly selected: boolean;
  /** Set by the UI layer: focus the grid (`Enter` on a node-selected block). */
  onEnter: (() => void) | null;
}

/** All database blocks of one editor, plus the creation provider. */
export interface DatabaseRegistry {
  list(): readonly DatabaseHost[];
  get(id: string): DatabaseHost | null;
  subscribe(cb: () => void): () => void;
  /** @internal Used by the node view. */
  register(host: DatabaseHost): () => void;
  /** @internal Tell everybody who follows: a node was updated, or there is a provider now. */
  touch(): void;
  /** The host's way to create databases (set by `<DatabaseBlocks>`; `null` hides the slash items). */
  provider: DatabaseProvider | null;
  /** Whether the page brings its own `<DatabaseBlocks>`: the built-in one of `<Editor>` stands back then. */
  readonly taken: boolean;
  /** Say that the views of this editor's databases are taken care of, until the returned function is called. */
  take(): () => void;
}

/** Create the per-editor registry (one per compiled schema: two editors on a page never share blocks). */
export function createDatabaseRegistry(): DatabaseRegistry {
  const hosts = createHostSet<DatabaseHost>();
  let takers = 0;
  const count = (by: 1 | -1): void => {
    takers += by;
    hosts.touch();
  };
  return {
    ...hosts,
    provider: null,
    get taken() {
      return takers > 0;
    },
    take() {
      let on = true;
      count(1);
      return () => {
        if (on) count(-1);
        on = false;
      };
    },
  };
}
