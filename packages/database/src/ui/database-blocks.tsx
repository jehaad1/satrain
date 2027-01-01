import type { DatabaseHost, DatabaseViewKind } from "@satrain/core";
import { BlockErrorBoundary, useEditorContext } from "@satrain/react";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { DatabaseAdapter } from "../adapter.ts";
import { documentDatabaseAdapter } from "../document-adapter.ts";
import { ensureDatabaseMessages } from "../i18n/index.ts";
import type { View } from "../model.ts";
import { newView } from "../view/model.ts";
import type { DatabaseCapabilities } from "./capabilities.ts";
import type { UserLookup } from "./context.tsx";
import { DatabaseView } from "./database-view.tsx";
import { Skeleton } from "./states.tsx";

/** Props of {@link DatabaseBlocks}. */
export interface DatabaseBlocksProps {
  /** Your store. Without one each database is kept in its own block, inside the document. */
  readonly adapter?: DatabaseAdapter;
  /** Open a row page (host routing). */
  readonly onOpenRow?: (databaseId: string, rowId: string) => void;
  readonly users?: UserLookup;
  /** "Now" in epoch ms for every database (default: the real clock). */
  readonly now?: number;
  /** Switch direct-manipulation features off for every database block (all on by default). */
  readonly capabilities?: DatabaseCapabilities;
  /** Stand back while another `<DatabaseBlocks>` is in the same editor (how `<Editor>` brings its built-in one). */
  readonly fallback?: boolean;
}

/** A database that was picked before its code was here: `new.<view>.<template>.<any>`, and no rows yet. */
const PICKED = /^new\.([a-z]+)\.(tasks|crm|blank)\./;
/** In a shared document the person who picked it makes it; after this long anybody does. */
const OTHERS_WAIT = 8000;
const pickedOf = (host: DatabaseHost): RegExpExecArray | null => {
  const { databaseId, data } = host.attrs();
  return data ? null : PICKED.exec(databaseId ?? "");
};

/**
 * Renders the views of every `database` block of the surrounding `<Editor>` and installs the creation provider, so the
 * slash items (`/database`, `/board`, …) work. Mount it once as a child of `<Editor>`; it needs no options: without an
 * adapter the rows are saved with the document, and a block that already holds its rows opens next to those of an adapter. Implements the block protocol: events inside the block never reach ProseMirror, `Esc` returns to a node selection of the block,
 * `Enter` on a selected block moves into it, views are created lazily with the block.
 */
export function DatabaseBlocks({
  adapter,
  onOpenRow,
  users,
  now,
  capabilities,
  fallback = false,
}: DatabaseBlocksProps): React.JSX.Element | null {
  const { editor } = useEditorContext();
  ensureDatabaseMessages(editor.t);
  const hosts = useSyncExternalStore(
    (cb) => editor.databases.subscribe(cb),
    () => editor.databases.list(),
    () => editor.databases.list(),
  );
  const locale = editor.t.locale;
  const names = useRef(users);
  names.current = users;
  const stored = useMemo(
    () =>
      documentDatabaseAdapter(editor.databases, {
        locale,
        nameOf: (id) => names.current?.(id)?.name,
      }),
    [editor, locale],
  );
  useEffect(() => stored.connect(), [stored]);
  /** The database the person has just made: its name is waiting to be typed. */
  const fresh = useRef<string | null>(null);
  const maker = adapter ?? stored;
  useEffect(() => (fallback ? undefined : editor.databases.take()), [editor, fallback]);
  // Slash items need a way to make databases; without `createDatabase` they stay hidden.
  useEffect(() => {
    if (!maker.createDatabase) return;
    const provider = {
      async create(init: { template?: "tasks" | "crm" | "blank"; view?: string }) {
        const create = maker.createDatabase;
        if (!create) throw new Error("This adapter cannot create databases.");
        const wanted = init.view ?? "table";
        const databaseId = await create.call(maker, {
          name: "",
          template: init.template ?? "blank",
          view: wanted as View["type"], // as-ok: view kinds match
        });
        fresh.current = databaseId;
        const schema = maker.schema(databaseId).getSnapshot();
        if (typeof schema === "string") return { databaseId, viewId: null };
        let view = schema.views.find((v) => v.type === wanted);
        if (!view) {
          view = newView(
            `v${Date.now().toString(36)}`,
            editor.t.t(`database.type.${wanted}` as "database.type.table"),
            wanted as never,
            schema.fields,
          ); // as-ok: view kinds match
          await maker.saveView(databaseId, view);
        }
        return { databaseId, viewId: view.id };
      },
    };
    editor.databases.provider = provider;
    editor.databases.touch(); // a menu that is open shows them
    return () => {
      if (editor.databases.provider === provider) editor.databases.provider = null;
    };
  }, [maker, editor]);
  // What was picked while this code was on its way gets its rows now.
  const filled = useRef(new Set<string>());
  useEffect(() => {
    const timers = hosts.map((host) => {
      const [picked, view, template] = pickedOf(host) ?? [];
      const id = host.attrs().databaseId;
      if (!picked || !id || !host.editable || filled.current.has(id)) return 0;
      const make = async (): Promise<void> => {
        const { provider } = editor.databases;
        if (!provider || !pickedOf(host) || filled.current.has(id)) return;
        filled.current.add(id);
        try {
          const chosen = host.selected;
          const made = await provider.create({
            view: view as DatabaseViewKind, // as-ok: a view that is not known becomes a table
            template: template as "blank", // as-ok: matched above
          });
          if (!chosen) fresh.current = null; // the person went on writing: leave the keyboard where it is
          host.setAttrs({ databaseId: made.databaseId, viewId: made.viewId ?? null });
        } catch (error) {
          filled.current.delete(id);
          editor.diagnostics.report(error);
        }
      };
      return setTimeout(make, editor.sync && !host.selected ? OTHERS_WAIT : 0);
    });
    return () => timers.forEach(clearTimeout);
  }, [hosts, editor]);
  // `Enter` on a node-selected block moves into it (docs/internals/database.md §6), like islands.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-attach once a host exists (the view is mounted by then)
  useEffect(() => {
    if (!editor.isMounted) return;
    const dom = editor.tiptap.view.dom;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.isComposing)
        return;
      const host = editor.databases.list().find((h) => h.selected);
      if (!host?.editable || !host.onEnter) return;
      // The focus is in the block already (a cell was pressed while the block was selected): the key is the cell's.
      if (host.element.contains(e.target as Node | null)) return; // as-ok: DOM event target
      e.preventDefault();
      e.stopPropagation();
      host.onEnter();
    };
    dom.addEventListener("keydown", onKey, true);
    return () => dom.removeEventListener("keydown", onKey, true);
  }, [editor, hosts.length]);
  if (hosts.length === 0) return null;
  const adapterOf = (host: DatabaseHost): DatabaseAdapter => {
    const { databaseId, data } = host.attrs();
    return !adapter || data || (databaseId && stored.has(databaseId)) ? stored : adapter;
  };
  return (
    <>
      {hosts.map((host) =>
        createPortal(
          <BlockErrorBoundary key={host.id} editor={editor} data={() => host.attrs()}>
            <Block
              host={host}
              adapter={adapterOf(host)}
              fresh={fresh}
              onOpenRow={onOpenRow}
              users={users}
              now={now}
              capabilities={capabilities}
            />
          </BlockErrorBoundary>,
          host.element,
        ),
      )}
    </>
  );
}

function Block({
  host,
  adapter,
  onOpenRow,
  users,
  now,
  capabilities,
  fresh,
}: {
  fresh: { current: string | null };
  now: number | undefined;
  capabilities: DatabaseCapabilities | undefined;
  host: DatabaseHost;
  adapter: DatabaseAdapter;
  onOpenRow: DatabaseBlocksProps["onOpenRow"];
  users: UserLookup | undefined;
}): React.JSX.Element {
  const attrs = host.attrs();
  const picked = pickedOf(host);
  const { t } = useEditorContext().editor.t;
  // Esc inside the block (not consumed by an editor / menu) returns to the page; Enter on a selected block enters it.
  useEffect(() => {
    const el = host.element;
    const onKey = (e: KeyboardEvent): void => {
      // In a field it ends the writing, and the field says where the focus goes.
      const writing = (e.target as HTMLElement).matches("input, textarea"); // as-ok: DOM event target
      if (e.key === "Escape" && !e.defaultPrevented && !writing) {
        e.preventDefault();
        host.select();
      }
    };
    host.onEnter = () => {
      host.element.inert = false;
      const first = "[role=gridcell][tabindex='0'], [data-row][tabindex='0']";
      (
        el.querySelector<HTMLElement>(first) ??
        el.querySelector<HTMLElement>("[tabindex='0'], button, input")
      )?.focus();
    };
    el.addEventListener("keydown", onKey);
    return () => {
      el.removeEventListener("keydown", onKey);
      host.onEnter = null;
    };
  }, [host]);
  if (picked)
    return (
      <div className="satrain-db">
        <Skeleton t={t} type={picked[1] as View["type"]} head />
      </div>
    ); // as-ok: another word is drawn as rows
  if (!attrs.databaseId)
    return (
      <div className="satrain-db satrain-db--unavailable">
        <DatabaseView adapter={adapter} databaseId="" onRemove={() => host.remove()} />
      </div>
    );
  return (
    <DatabaseView
      adapter={adapter}
      databaseId={attrs.databaseId}
      viewId={attrs.viewId}
      showTitle={attrs.showTitle}
      fresh={fresh}
      height={attrs.height}
      {...(users ? { users } : {})}
      {...(now !== undefined ? { now } : {})}
      {...(capabilities ? { capabilities } : {})}
      onViewChange={(id) => host.setAttrs({ viewId: id })}
      onRemove={() => host.remove()}
      {...(onOpenRow
        ? { onOpenRow: (rowId: string) => onOpenRow(attrs.databaseId as string, rowId) }
        : {})} // as-ok: checked above
    />
  );
}
