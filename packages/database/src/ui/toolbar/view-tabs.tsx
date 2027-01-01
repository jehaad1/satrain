import { Icon, IconButton, Menu, type MenuEntry, rectOf } from "@satrain/react";
import { useEffect, useRef, useState } from "react";
import type { View } from "../../model.ts";
import { saveInView } from "../../view/saves.ts";
import { useDatabaseUI } from "../context.tsx";
import { RenameIcon } from "../field-icon.tsx";
import { ADDABLE_VIEWS } from "../view-registry.tsx";

const TYPES = ["table", "board", "list", "gallery", "calendar", "timeline", "chart"] as const;
const ICONS = {
  table: "table",
  board: "board",
  list: "rows",
  gallery: "gallery",
  calendar: "calendar",
  timeline: "timeline",
  chart: "chart",
} as const;

/** How far the names fade out where they go on (`--satrain-space-3`). */
const FADE = 12;

/** Props of {@link ViewTabs}. */
export interface ViewTabsProps {
  readonly onAddView: (type: View["type"]) => void;
  /** What stands at the other end of the line. */
  readonly end?: React.ReactNode;
}

/** View tabs (`role=tablist`, arrow keys in reading direction) with an add-view menu and a per-view menu (rename, duplicate, delete). */
export function ViewTabs({ onAddView, end }: ViewTabsProps): React.JSX.Element {
  const { t, dir, schema, savedView, can, adapter, databaseId, selectView } = useDatabaseUI();
  const [menu, setMenu] = useState<"add" | "view" | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const addAnchor = useRef<HTMLElement | null>(null);
  const tabs = schema.views;
  const editable = can("editView");
  const onKey = (e: React.KeyboardEvent<HTMLElement>, i: number): void => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = tabs[(i + step * (dir === "rtl" ? -1 : 1) + tabs.length) % tabs.length];
    if (next) {
      selectView(next.id);
      refs.current[next.id]?.focus();
    }
  };
  const duplicate = (): void => {
    const id = `v${Date.now().toString(36)}`;
    saveInView(
      adapter
        .saveView(databaseId, { ...savedView, id, name: `${savedView.name} (2)` })
        .then(() => selectView(id)),
    );
  };
  const viewItems: MenuEntry[] = [
    { id: "rename", label: t("database.renameView"), icon: <RenameIcon /> },
    { id: "duplicate", label: t("database.duplicateView"), icon: <Icon name="copy" /> },
    ...(tabs.length > 1
      ? [{ id: "delete", label: t("database.deleteView"), icon: <Icon name="trash" /> }]
      : []),
  ];
  const list = useRef<HTMLDivElement>(null);
  const activeId = savedView.id;
  const shared = Boolean(end);
  // A tab bar wider than its place scrolls: bring the active tab fully into it (the page itself never moves).
  // biome-ignore lint/correctness/useExhaustiveDependencies: what comes at the end of the line takes room from it
  useEffect(() => {
    const bar = list.current;
    const tab = refs.current[activeId];
    if (!bar || !tab) return;
    const [b, r] = [rectOf(bar), rectOf(tab)];
    const [left, right] = dir === "rtl" ? [b.left + FADE, b.right] : [b.left, b.right - FADE];
    if (r.left < left) bar.scrollLeft += r.left - left;
    else if (r.right > right) bar.scrollLeft += r.right - right;
  }, [activeId, shared, dir]);
  return (
    <div className="satrain-db-tabs">
      <div
        ref={list}
        role="tablist"
        aria-label={t("database.views")}
        className="satrain-db-tablist"
      >
        {tabs.map((v, i) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            ref={(el) => {
              refs.current[v.id] = el;
            }}
            id={`satrain-db-tab-${v.id}`}
            aria-selected={savedView.id === v.id}
            tabIndex={savedView.id === v.id ? 0 : -1}
            className="satrain-db-tab"
            {...(editable && savedView.id === v.id
              ? { "aria-haspopup": "menu", "aria-expanded": menu === "view" }
              : {})}
            data-tip={editable && savedView.id === v.id ? t("database.viewMenu") : undefined}
            onClick={() => {
              if (savedView.id !== v.id) selectView(v.id);
              else if (editable) setMenu(menu === "view" ? null : "view");
            }}
            onContextMenu={(e) => {
              if (!editable) return;
              e.preventDefault();
              if (savedView.id !== v.id) selectView(v.id);
              setMenu("view");
            }}
            onKeyDown={(e) => onKey(e, i)}
          >
            <Icon name={ICONS[v.type]} />
            <bdi>{v.name}</bdi>
          </button>
        ))}
      </div>
      {rename ? (
        <input
          className="satrain-db-input satrain-db-tab-name"
          dir="auto"
          // biome-ignore lint/a11y/noAutofocus: rename was started by the user
          autoFocus
          aria-label={t("database.viewName")}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            const v = tabs.find((x) => x.id === rename);
            setRename(null);
            if (v && draft.trim() && draft !== v.name)
              saveInView(adapter.saveView(databaseId, { ...v, name: draft.trim() }));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            else if (e.key === "Escape") setRename(null);
          }}
        />
      ) : null}
      {editable ? (
        <IconButton
          ref={(el) => {
            addAnchor.current = el;
          }}
          icon="plus"
          label={t("database.addView")}
          aria-haspopup="menu"
          onClick={() => setMenu("add")}
        />
      ) : null}
      {end}
      {menu === "add" ? (
        <Menu
          open
          anchor={addAnchor.current}
          dir={dir}
          label={t("database.addView")}
          itemRole="menuitem"
          items={TYPES.filter((ty) => ADDABLE_VIEWS.includes(ty)).map((ty) => ({
            id: ty,
            label: t(`database.type.${ty}` as "database.type.table"),
            icon: <Icon name={ICONS[ty]} />,
          }))}
          onSelect={(id) => {
            setMenu(null);
            onAddView(id as View["type"]);
          }}
          onDismiss={() => setMenu(null)}
        />
      ) : null}
      {menu === "view" ? (
        <Menu
          open
          anchor={refs.current[savedView.id] ?? null}
          dir={dir}
          label={t("database.viewMenu")}
          itemRole="menuitem"
          items={viewItems}
          onSelect={(id) => {
            setMenu(null);
            if (id === "rename") {
              setDraft(savedView.name);
              setRename(savedView.id);
            } else if (id === "duplicate") duplicate();
            else if (id === "delete") {
              const other = tabs.find((x) => x.id !== savedView.id);
              saveInView(
                adapter
                  .deleteView(databaseId, savedView.id)
                  .then(() => other && selectView(other.id)),
              );
            }
          }}
          onDismiss={() => setMenu(null)}
        />
      ) : null}
    </div>
  );
}
