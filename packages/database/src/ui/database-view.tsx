import { createStore } from "@satrain/core";
import { useEditorContext, useEditorState } from "@satrain/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DatabaseAdapter } from "../adapter.ts";
import { computeFormulas, type FormulaContext } from "../formula/index.ts";
import { ensureDatabaseMessages } from "../i18n/index.ts";
import type { Row, View } from "../model.ts";
import { groupRows } from "../query.ts";
import { hasRelations, mergeComputed } from "../relations.ts";
import type { Computed } from "../values.ts";
import { applyViewEdit, isDirty } from "../view/edit.ts";
import { countConditions, emptyGroup } from "../view/filter-ui.ts";
import { queryOf, type ViewOverlay, visibleFieldsOf } from "../view/model.ts";
import { startValues } from "../view/new-row.ts";
import { saveInView } from "../view/saves.ts";
import { ViewBoundary } from "./boundary.tsx";
import { type DatabaseCapabilities, resolveCapabilities } from "./capabilities.ts";
import { type DatabaseUI, DatabaseUIContext, type UserLookup } from "./context.tsx";
import { handleHistoryKey } from "./history-keys.ts";
import {
  type TitleCache,
  useCoarsePointer,
  useMinuteClock,
  useRows,
  useSchemaState,
  useStoreValue,
  useTitleCache,
} from "./hooks.ts";
import { useKeptFocus } from "./kept-focus.ts";
import { RowPage } from "./row-page/row-page.tsx";
import { LoadFailed, Skeleton, Told, Unsaved, useSaves } from "./states.tsx";
import { TableView } from "./table/table-view.tsx";
import { DatabaseTitle } from "./title.tsx";
import { DatabaseToolbar } from "./toolbar/toolbar.tsx";
import { useAttach } from "./use-attach.ts";
import { useNewRow } from "./use-new-row.ts";
import { VIEW_COMPONENTS } from "./view-registry.tsx";

// module-state-ok: never written to
const NONE: readonly Row[] = [];
/** An adapter that says nothing about failures. */
const FINE = createStore<(() => void) | null>(null); // module-state-ok: never written
/** Rows fetched per page (the table loads more as you scroll). */
const PAGE = 200;
/** Views that need every row at once (board, calendar, timeline, chart) fetch up to this many. */
const ALL = 5000;

/** Props of {@link DatabaseView}. */
export interface DatabaseViewProps {
  readonly adapter: DatabaseAdapter;
  readonly databaseId: string;
  /** Active view (controlled: the block stores it). `null` / unknown = the database's first view. */
  readonly viewId?: string | null;
  readonly onViewChange?: (viewId: string) => void;
  /** Open a row on a page of the host (routing). Without it a row opens beside the view, with all its properties. */
  readonly onOpenRow?: (rowId: string) => void;
  readonly users?: UserLookup;
  /** Show the database title above the views (default true). */
  readonly showTitle?: boolean | null;
  /** Fixed block height in px. */
  readonly height?: number | null;
  /** "Remove block" for the unavailable state. */
  readonly onRemove?: () => void;
  readonly className?: string;
  /** "Now" in epoch ms (relative filters, today marker); default: the real clock. Inject it for deterministic demos and tests. */
  readonly now?: number;
  /** @internal Holds the id of a database that was just made: its name is ready to type. */
  readonly fresh?: { current: string | null };
  /** Turn direct-manipulation features off (drag to reorder, "+" handles, drag to create). All on by default. */
  readonly capabilities?: DatabaseCapabilities;
}

/**
 * One database: toolbar (view tabs, search, filter, sort, group, fields) and the active view. Renders inside an
 * `<Editor>` / `<EditorProvider>` (it uses the editor's popovers, locale and live region). Viewer-private filters and
 * sorts are a draft until "Save to view"; layout settings are saved when the host lets this viewer edit views.
 */
export function DatabaseView(props: DatabaseViewProps): React.JSX.Element {
  const { editor, announce } = useEditorContext();
  const { adapter, databaseId } = props;
  ensureDatabaseMessages(editor.t);
  const state = useSchemaState(adapter, databaseId);
  const again = useStoreValue(
    useMemo(() => adapter.failed?.(databaseId) ?? FINE, [adapter, databaseId]),
  );
  const t = editor.t.t;
  if (state === "loading")
    return (
      <div className="satrain-db" aria-busy={again === null}>
        {again ? (
          <LoadFailed text={t("database.failed")} t={t} retry={again} />
        ) : (
          <Skeleton t={t} type="table" head />
        )}
      </div>
    );
  if (state === "notFound")
    return (
      <div className="satrain-db satrain-db--unavailable" role="alert">
        <p>{t("database.unavailable")}</p>
        {props.onRemove && editor.isEditable ? (
          <button type="button" className="satrain-btn" onClick={props.onRemove}>
            {t("database.removeBlock")}
          </button>
        ) : null}
      </div>
    );
  return <Loaded {...props} schema={state} announce={announce} again={again} />;
}

function Loaded({
  schema,
  announce,
  again,
  adapter: store,
  ...props
}: DatabaseViewProps & {
  schema: import("../model.ts").DatabaseSchema;
  announce: (m: string) => void;
  /** Loading failed: asks for it again. */
  again: (() => void) | null;
}): React.JSX.Element {
  const { editor, rootRef, portalHost } = useEditorContext();
  const { databaseId } = props;
  const saves = useSaves(store, databaseId);
  const { adapter, history } = saves;
  const overlayHost = useCallback(
    () => (rootRef.current ? portalHost(rootRef.current).element : null),
    [rootRef, portalHost],
  );
  const t = editor.t.t;
  const editable = useEditorState(editor, (e) => e.isEditable, Object.is);
  const clock = useMinuteClock();
  const now = props.now ?? clock;
  const [activeId, setActiveId] = useState<string | null>(props.viewId ?? null);
  useEffect(() => setActiveId(props.viewId ?? null), [props.viewId]);
  const savedView = saves.view(
    schema.views.find((v) => v.id === activeId) ?? (schema.views[0] as View), // as-ok: a database always has a view
  );
  const [drafts, setDrafts] = useState<Readonly<Record<string, View>>>({});
  const working = drafts[savedView.id] ?? savedView;
  const [overlay, setOverlay] = useState<ViewOverlay>({});
  const [limit, setLimit] = useState(PAGE);
  /** The row whose page is open (when the host has no row pages of its own). */
  const [openRow, setOpenRow] = useState<string | null>(null);
  const can = useCallback(
    (action: Parameters<DatabaseAdapter["can"]>[0]) => adapter.can(action, databaseId) && editable,
    [adapter, databaseId, editable],
  );
  const cap = useMemo(
    () => resolveCapabilities(props.capabilities, can),
    [props.capabilities, can],
  );
  const wantsAll =
    working.type === "board" ||
    working.type === "calendar" ||
    working.type === "timeline" ||
    working.type === "chart";
  const most = store.holdsAllRows ? Number.MAX_SAFE_INTEGER : wantsAll ? ALL : limit;
  const groupSpec =
    working.type === "table" || working.type === "board" ? working.group : undefined;
  const query = useMemo(
    () => queryOf(working, overlay, most, groupSpec),
    [working, overlay, most, groupSpec],
  );
  const { page, loading } = useRows(store, databaseId, query);
  const stored = page?.rows ?? NONE;
  const changed = saves.version.getSnapshot();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the version says that what is laid over the rows differs
  const rows = useMemo(() => saves.rows(stored), [saves, stored, changed]);
  const titles = useTitleCache(adapter, page);
  const attach = useAttach(editor, history, rows);
  // After an edit only the changed rows are computed again, unless other databases have a say in them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another language, other texts
  const known = useMemo<{ known?: NonNullable<FormulaContext["known"]> }>(
    () => (hasRelations(schema.fields) ? {} : { known: new WeakMap() }),
    [schema.fields, editor.t.locale],
  );
  const computed = useMemo<Computed>(() => {
    // Rollups come from the adapter (they read other databases); formulas run here and may read them by name.
    const rollups: Computed = new Map(Object.entries(page?.computed ?? {}));
    return mergeComputed(
      rollups,
      computeFormulas(rows, schema.fields, {
        locale: editor.t.locale,
        now,
        base: rollups,
        ...known,
      }),
    );
  }, [rows, page?.computed, schema.fields, editor.t.locale, now, known]);
  // `titles.version` changes when titles arrive: a new function then, so that whatever shows one reads it again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: version is the invalidation signal for titleOf
  const titleOf = useCallback<TitleCache["titleOf"]>(
    (id, row) => titles.titleOf(id, row),
    [titles.titleOf, titles.version],
  );
  const ctx = useMemo(
    () => ({
      locale: editor.t.locale,
      now,
      computed,
      titleOf,
      nameOf: (id: string) => props.users?.(id)?.name,
    }),
    [editor.t.locale, now, computed, titleOf, props.users],
  );
  const groups = useMemo(
    () => (groupSpec ? groupRows(rows, schema.fields, groupSpec, ctx, working.sort) : null),
    [groupSpec, rows, schema.fields, ctx, working.sort],
  );
  const fieldMap = useMemo(() => new Map(schema.fields.map((f) => [f.id, f])), [schema.fields]);

  const editView = useCallback(
    (next: View): void => {
      const plan = applyViewEdit(savedView, working, next, can("editView"));
      setDrafts((d) => {
        const { [savedView.id]: _drop, ...rest } = d;
        return plan.draft ? { ...rest, [savedView.id]: plan.draft } : rest;
      });
      if (plan.persist) saveInView(adapter.saveView(databaseId, plan.persist));
    },
    [adapter, databaseId, savedView, working, can],
  );
  const selectView = useCallback(
    (id: string): void => {
      setActiveId(id);
      setOverlay({});
      setLimit(PAGE);
      props.onViewChange?.(id);
    },
    [props.onViewChange],
  ); // eslint-disable-line

  const starters = useMemo(() => startValues(working, schema.fields), [working, schema.fields]);
  const total = page?.totalCount ?? 0;
  const hasMore = !wantsAll && page !== null && page.nextCursor !== null;
  /** A row that was just made and has no place in its view: its page starts on its name. */
  const [newPage, setNewPage] = useState<Row | null>(null);
  const newRow = useNewRow({
    history,
    page: () => rootRef.current?.ownerDocument,
    starters,
    rows,
    loading,
    hasMore,
    loadAll: () => setLimit((l) => Math.max(l, total) + PAGE),
    drawsRows: working.type !== "chart",
    onOpen: (row) => {
      setNewPage(row);
      (props.onOpenRow ?? setOpenRow)(row.id);
    },
    onAdded: () => announce(t("database.row.added")),
  });
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [told, tell] = useState("");
  const closeRow = useCallback(
    (id: string) => {
      setOpenRow(null);
      setNewPage(null);
      // Back to the row that was read last, which can be another element than the one that was pressed: the card moved
      // to another column meanwhile, or the arrows went on to the next row.
      requestAnimationFrame(() => {
        const row = root?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);
        (row?.querySelector<HTMLElement>("[data-title]") ?? row)?.focus();
      });
    },
    [root],
  );
  const focusItem = useKeptFocus(root, (id) => rows.some((r) => r.id === id));

  const addedField = useRef<string | null>(null);
  const ui: DatabaseUI = {
    editor,
    adapter,
    databaseId,
    schema,
    view: working,
    savedView,
    fields: schema.fields,
    fieldMap,
    ctx,
    titles,
    history,
    overlay,
    setOverlay,
    editView,
    can,
    t,
    dir: editor.dir,
    announce,
    tell,
    overlayHost,
    onOpenRow: props.onOpenRow ?? setOpenRow,
    hostPage: props.onOpenRow !== undefined,
    users: props.users,
    selectView,
    ...newRow,
    placeRow: saves.place,
    attach,
    focusItem,
    starters,
    addedField,
    readOnly: !editable,
    cap,
  };
  const filtered = countConditions(working.filter) > 0;
  const unmatched =
    page !== null && rows.length === 0 && !loading && (filtered || Boolean(overlay.search));
  const Active = VIEW_COMPONENTS[working.type] ?? TableView;
  const dirty = isDirty(savedView, working, can("editView"));
  const showTitle = props.showTitle !== false;
  const coarse = useCoarsePointer();
  const [fresh] = useState(() => props.fresh?.current === databaseId);
  useEffect(() => {
    if (fresh && props.fresh) props.fresh.current = null;
  }, [fresh, props.fresh]);
  return (
    <DatabaseUIContext.Provider value={ui}>
      <section
        ref={setRoot}
        onKeyDown={(e) => handleHistoryKey(e, ui)}
        className={["satrain-db", props.className].filter(Boolean).join(" ")}
        aria-label={schema.name || t("database.untitled")}
        data-view={working.type}
        data-unmatched={unmatched ? "" : undefined}
        style={props.height ? { blockSize: props.height } : undefined}
      >
        <DatabaseToolbar
          title={
            showTitle ? (
              <>
                <DatabaseTitle
                  fresh={fresh}
                  onDone={() => {
                    const at = (q: string): HTMLElement | null | undefined =>
                      root?.querySelector<HTMLElement>(q);
                    const cell = at("[role=gridcell][tabindex='0']");
                    (cell ?? at(".satrain-db-new"))?.focus();
                    // A cell takes no keys on a phone: the keyboard that is open would leave. It opens for writing.
                    if (coarse)
                      cell?.dispatchEvent(
                        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
                      );
                  }}
                />
                {page && total > 0 ? (
                  // The count is announced (and named) by the toolbar's status; here it is only the number.
                  <span className="satrain-db__count" aria-hidden="true">
                    {new Intl.NumberFormat(ctx.locale).format(total)}
                  </span>
                ) : null}
              </>
            ) : null
          }
          dirty={dirty}
          onSave={() => {
            saveInView(adapter.saveView(databaseId, working));
            setDrafts((d) => {
              const { [savedView.id]: _x, ...rest } = d;
              return rest;
            });
          }}
          onReset={() =>
            setDrafts((d) => {
              const { [savedView.id]: _x, ...rest } = d;
              return rest;
            })
          }
          total={total}
          visibleFields={visibleFieldsOf(working, schema.fields)}
          onNewRow={() => newRow.startRow({ ...newRow.placeNew.current?.(), ...starters })}
        />
        <ViewBoundary
          resetKey={savedView.id}
          message={t("database.error")}
          retryLabel={t("database.retry")}
        >
          {page === null ? (
            again ? (
              <LoadFailed text={t("database.error")} t={t} retry={again} />
            ) : (
              <Skeleton t={t} type={working.type} />
            )
          ) : unmatched && working.type === "chart" ? null : (
            <Active
              rows={rows}
              groups={groups}
              total={total}
              hasMore={hasMore}
              loadMore={() => setLimit((l) => l * 2)} // each time as many again: few requests, however far one scrolls
              loading={loading}
            />
          )}
          {unmatched ? (
            <div className="satrain-db-empty" role="status">
              <span>{t("database.noMatches")}</span>
              <button
                type="button"
                className="satrain-btn"
                onClick={() => {
                  setOverlay({});
                  if (filtered) editView({ ...working, filter: emptyGroup() });
                }}
              >
                {t("database.showAll")}
              </button>
            </div>
          ) : rows.length === 0 && page && !cap.addRows && working.type !== "chart" ? (
            <div className="satrain-db-empty" role="status">
              {t("database.noRows")}
            </div>
          ) : null}
        </ViewBoundary>
        {told ? <Told message={told} onDone={() => tell("")} /> : null}
        <Unsaved saves={saves} again={page ? again : null} t={t} />
        {openRow ? (
          <RowPage id={openRow} rows={rows} fresh={newPage} onGo={setOpenRow} onClose={closeRow} />
        ) : null}
      </section>
    </DatabaseUIContext.Provider>
  );
}
