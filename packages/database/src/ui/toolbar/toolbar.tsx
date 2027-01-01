import { Icon, IconButton, type IconName, Menu, type MenuEntry } from "@satrain/react";
import { useRef, useState } from "react";
import type { Field, View } from "../../model.ts";
import { countConditions, emptyGroup, finished } from "../../view/filter-ui.ts";
import { newView } from "../../view/model.ts";
import { saveInView } from "../../view/saves.ts";
import { useDatabaseUI } from "../context.tsx";
import { FieldEditorDialog } from "../field-editor.tsx";
import { useSize } from "../hooks.ts";
import { downloadText, exportView } from "../import-export.ts";
import { Chips, Draft } from "./chips.tsx";
import { FieldsPopover } from "./fields-popover.tsx";
import { FilterPopover } from "./filter-popover.tsx";
import { GroupMenu, SortPopover } from "./popovers.tsx";
import { Search } from "./search.tsx";
import { useCsvImport } from "./use-csv-import.ts";
import { ViewTabs } from "./view-tabs.tsx";

type Tool = "filter" | "sort" | "group" | "fields" | "more" | "field";

/** Props of {@link DatabaseToolbar}. */
export interface DatabaseToolbarProps {
  /** The name of the database, when it is shown. */
  readonly title: React.ReactNode;
  readonly dirty: boolean;
  readonly onSave: () => void;
  readonly onReset: () => void;
  readonly total: number;
  readonly visibleFields: readonly Field[];
  readonly onNewRow: () => void;
}

/** Under this width the tools do not fit in one row: grouping and fields move into the "more" menu. */
const CRAMPED = 380;

/** The name and the tools in one line, the views under it, and what is filtered when something is. */
export function DatabaseToolbar({
  title,
  dirty,
  onSave,
  onReset,
  total,
  visibleFields,
  onNewRow,
}: DatabaseToolbarProps): React.JSX.Element {
  const ui = useDatabaseUI();
  const { t, view, can, dir } = ui;
  const [open, setOpen] = useState<Tool | null>(null);
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const { width } = useSize(bar);
  const cramped = width > 0 && width < CRAMPED;
  const groups = view.type === "table" || view.type === "board" || view.type === "timeline";
  const buttons = useRef<Partial<Record<Tool, HTMLElement | null>>>({});
  /** Where the open popover stands when it was not opened from its own button. */
  const [from, setFrom] = useState<HTMLElement | null>(null);
  const csv = useCsvImport();
  const conditions = countConditions(view.filter);
  const close = (): void => setOpen(null);
  const show = (tool: Tool | null, at: HTMLElement | null = null): void => {
    setFrom(at);
    setOpen(tool);
  };
  const anchor = (tool: Tool): HTMLElement | null =>
    (from?.isConnected ? from : null) ?? buttons.current[tool] ?? buttons.current.more ?? null;
  const tool = (id: Tool, icon: IconName, label: string, active = 0): React.JSX.Element => (
    <IconButton
      ref={(el) => {
        buttons.current[id] = el;
      }}
      icon={icon}
      label={label}
      aria-haspopup={id === "more" || id === "group" ? "menu" : "dialog"}
      aria-expanded={open === id && !from}
      {...(active > 0 ? { "data-active": "", "data-count": active } : {})}
      onClick={() => show(open === id && !from ? null : id)}
    />
  );
  const moreItems: MenuEntry[] = [
    ...(cramped
      ? [
          ...(groups
            ? [{ id: "group", label: t("database.group"), icon: <Icon name="rows" /> }]
            : []),
          { id: "fields", label: t("database.fields"), icon: <Icon name="eye" /> },
          { kind: "separator", id: "sep" } as const,
        ]
      : []),
    { id: "export", label: t("database.exportCsv"), icon: <Icon name="download" /> },
    ...(can("createRow")
      ? [{ id: "import", label: t("database.importCsv"), icon: <Icon name="upload" /> }]
      : []),
  ];
  const onMore = (id: string): void => {
    setOpen(null);
    if (id === "group" || id === "fields") show(id);
    else if (id === "export")
      void exportView(ui, visibleFields).then((text) =>
        downloadText(
          bar?.ownerDocument ?? document,
          `${ui.schema.name || t("database.untitled")}.csv`,
          text,
        ),
      );
    else saveInView(csv.start(bar?.ownerDocument ?? document));
  };
  const apply = (next: View): void => ui.editView(next);
  const tabs = (
    <ViewTabs
      end={dirty ? <Draft onSave={onSave} onReset={onReset} /> : null}
      onAddView={(type) => {
        const id = `v${Date.now().toString(36)}`;
        saveInView(
          ui.adapter
            .saveView(
              ui.databaseId,
              newView(id, t(`database.type.${type}` as "database.type.table"), type, ui.fields),
            )
            .then(() => ui.selectView(id)),
        );
      }}
    />
  );
  return (
    <div
      ref={setBar}
      className="satrain-db-toolbar"
      role="toolbar"
      aria-label={ui.schema.name || t("database.untitled")}
      dir={dir}
      data-titled={title ? "" : undefined}
    >
      {title ? <div className="satrain-db__title">{title}</div> : null}
      {title ? null : tabs}
      <div className="satrain-db-toolbar__tools">
        <Search />
        {tool("filter", "filter", t("database.filter"), conditions)}
        {tool("sort", "sort", t("database.sort"), view.sort?.length ?? 0)}
        {groups && !cramped
          ? tool("group", "rows", t("database.group"), view.group && view.type !== "board" ? 1 : 0)
          : null}
        {cramped ? null : tool("fields", "eye", t("database.fields"))}
        {tool("more", "more", t("database.more"))}
        {can("createRow") ? (
          <button
            type="button"
            className="satrain-btn satrain-db-new"
            aria-label={t("database.newRowAria")}
            onClick={onNewRow}
          >
            {t("database.newRow")}
          </button>
        ) : null}
      </div>
      {title ? tabs : null}
      <Chips view={view} onOpen={show} onFilter={(filter) => apply({ ...view, filter })} />
      <div
        className="satrain-db-toolbar__status"
        role="status"
        data-quiet={csv.progress ? undefined : ""}
      >
        <span className="satrain-sr-only">
          {t("database.rows", { count: total })}
          {dirty ? ` ${t("database.unsaved")}` : ""}
        </span>
        {csv.progress ? (
          <span>
            {t("database.importProgress", csv.progress)}{" "}
            <button type="button" className="satrain-btn" onClick={csv.cancel}>
              {t("database.cancel")}
            </button>
          </span>
        ) : null}
      </div>
      {open === "filter" ? (
        <FilterPopover
          anchor={anchor("filter")}
          filter={view.filter ?? emptyGroup()}
          onChange={(filter) => apply({ ...view, filter })}
          onClose={() => {
            close();
            // What was never filled in is not kept.
            if (view.filter && finished(view.filter) !== view.filter)
              apply({ ...view, filter: finished(view.filter) });
          }}
          onEmpty={close}
        />
      ) : null}
      {open === "sort" ? (
        <SortPopover
          anchor={anchor("sort")}
          sort={view.sort ?? []}
          onChange={(sort) => apply({ ...view, sort })}
          onClose={close}
        />
      ) : null}
      {open === "group" ? (
        <GroupMenu
          anchor={anchor("group")}
          group={view.group}
          onChange={(group) => {
            const { group: _g, ...rest } = view;
            apply(group ? { ...rest, group } : rest);
          }}
          onClose={close}
        />
      ) : null}
      {open === "fields" ? (
        <FieldsPopover
          anchor={anchor("fields")}
          view={view}
          onChange={apply}
          onAdd={() => show("field")}
          onClose={close}
        />
      ) : null}
      {open === "field" ? (
        <FieldEditorDialog fieldId="new" mode="edit" anchor={anchor("fields")} onClose={close} />
      ) : null}
      {open === "more" ? (
        <Menu
          open
          anchor={buttons.current.more ?? null}
          dir={dir}
          label={t("database.more")}
          itemRole="menuitem"
          items={moreItems}
          onSelect={onMore}
          onDismiss={close}
        />
      ) : null}
    </div>
  );
}
