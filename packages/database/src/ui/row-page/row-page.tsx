import { activeElementOf, Icon, IconButton, Menu, Modal } from "@satrain/react";
import { useCallback, useEffect, useState } from "react";
import type { CellValue, Field, Row, RowId } from "../../model.ts";
import { cellOf, cellText } from "../../values.ts";
import { titleFieldOf } from "../../view/model.ts";
import { isWritable } from "../../view/paste.ts";
import { saveInView } from "../../view/saves.ts";
import { useDatabaseUI } from "../context.tsx";
import { FieldEditorDialog } from "../field-editor.tsx";
import { duplicateValues } from "../row-structure.ts";
import { LongText } from "./long-text.tsx";
import { Property } from "./property.tsx";

/** How long the page takes to slide away (ms); the CSS uses the same. */
const LEAVE = 180;

/** The row with this id, also while a filter or an edit has just taken it out of the view. */
function useOpenRow(
  id: RowId,
  rows: readonly Row[],
  fresh: Row | null,
): [Row | undefined, (row: Row) => void] {
  const live = rows.find((r) => r.id === id);
  const [kept, setKept] = useState(live ?? (fresh?.id === id ? fresh : undefined));
  useEffect(() => {
    if (live) setKept(live);
  }, [live]);
  return [live ?? (kept?.id === id ? kept : undefined), setKept];
}

/**
 * A row as a page: every property with room for it, beside the view it came from. It opens when the host gave no
 * `onOpenRow` of its own. The arrows (or Alt and the arrow keys) go through the rows of the view without closing it.
 */
export function RowPage({
  id,
  rows,
  fresh,
  onGo,
  onClose,
}: {
  readonly id: RowId;
  readonly rows: readonly Row[];
  /** A row that was just made: its page starts on its name. */
  readonly fresh: Row | null;
  readonly onGo: (id: RowId) => void;
  /** The page is gone; the row it showed last. */
  readonly onClose: (id: RowId) => void;
}): React.JSX.Element | null {
  const ui = useDatabaseUI();
  const { t, ctx, dir, fields, history, can, announce, readOnly } = ui;
  const [row, keep] = useOpenRow(id, rows, fresh);
  const [leaving, setLeaving] = useState(false);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [adding, setAdding] = useState<HTMLElement | null>(null);
  // State, not a ref: the overlay host is known a moment after the first render, and the focus has to wait for it.
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  const at = rows.findIndex((r) => r.id === id);
  const title = titleFieldOf(fields);
  const close = useCallback(() => {
    // What is being typed is saved by leaving its field; the page is gone before the browser would say so.
    const active = page?.ownerDocument.activeElement;
    if (active instanceof HTMLElement && page?.contains(active)) active.blur();
    setLeaving(true);
  }, [page]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => onClose(id), LEAVE);
    return () => clearTimeout(timer);
  }, [leaving, onClose, id]);
  useEffect(() => {
    // The name of a new row has it already.
    if (page && !page.contains(activeElementOf(page))) page.focus({ preventScroll: true });
  }, [page]);
  // A row that is gone (deleted here or by somebody else) has no page.
  useEffect(() => {
    if (!row) onClose(id);
  }, [row, onClose, id]);
  if (!row) return null;
  const go = (step: number): void => {
    const next = rows[at + step];
    if (at >= 0 && next) onGo(next.id);
  };
  const save = (field: Field, value: CellValue): void => {
    keep({ ...row, values: { ...row.values, [field.id]: value } });
    saveInView(history.updateRow(row, { [field.id]: value }));
  };
  const act = async (what: string): Promise<void> => {
    setMenu(null);
    if (what === "delete") {
      const next = rows[at + 1] ?? rows[at - 1];
      if (next) onGo(next.id);
      else close();
      await history.deleteRows([row]);
      announce(t("database.row.deleted", { count: 1 }));
      return;
    }
    onGo(await history.createRow(duplicateValues(fields, row), { after: row.id }));
    announce(t("database.row.added"));
  };
  const name = title ? cellText(title, cellOf(row, title, ctx), ctx) : "";
  const editable = can("updateRow") && !readOnly;
  const actions = [
    ...(can("createRow") && !readOnly
      ? [{ id: "duplicate", label: t("database.row.duplicate"), icon: <Icon name="copy" /> }]
      : []),
    ...(can("deleteRow") && !readOnly
      ? [{ id: "delete", label: t("database.row.delete"), icon: <Icon name="trash" /> }]
      : []),
  ];
  return (
    <Modal
      open
      label={name || t("database.board.cardTitle")}
      onClose={close}
      className={leaving ? "satrain-db-page satrain-db-page--leaving" : "satrain-db-page"}
    >
      <div
        ref={setPage}
        className="satrain-db-page__in"
        tabIndex={-1}
        dir={dir}
        onKeyDown={(e) => {
          const text = (e.target as HTMLElement).closest("input, textarea, select"); // as-ok: DOM event target
          if (!e.altKey || text || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          go(e.key === "ArrowDown" ? 1 : -1);
        }}
      >
        <header className="satrain-db-page__bar">
          <IconButton
            icon="arrow-up"
            label={t("database.page.previous")}
            aria-disabled={at <= 0}
            onClick={() => go(-1)}
          />
          <IconButton
            icon="arrow-down"
            label={t("database.page.next")}
            aria-disabled={at < 0 || at >= rows.length - 1}
            onClick={() => go(1)}
          />
          {at >= 0 ? (
            <span className="satrain-db-page__at" role="status">
              {t("database.page.position", { n: at + 1, count: rows.length })}
            </span>
          ) : null}
          <span className="satrain-db-page__gap" />
          {actions.length > 0 ? (
            <IconButton
              icon="more"
              label={t("database.row.actions")}
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              onClick={(e) => setMenu(menu ? null : e.currentTarget)}
            />
          ) : null}
          <IconButton icon="x" label={t("common.close")} onClick={close} />
        </header>
        {/* A new page for every row: nothing typed for one can end up in the next. */}
        <div key={row.id} className="satrain-db-page__body">
          {title ? (
            <LongText
              className="satrain-db-page__title"
              value={name}
              label={title.name}
              placeholder={t("database.board.cardTitle")}
              readOnly={!editable || !isWritable(title)}
              start={fresh?.id === id}
              onSave={(next) => save(title, next === "" ? null : next)}
            />
          ) : null}
          {fields
            .filter((f) => f.id !== title?.id)
            .map((f) => (
              <Property key={f.id} row={row} field={f} onSave={save} />
            ))}
          {can("editSchema") && !readOnly ? (
            <button
              type="button"
              className="satrain-btn satrain-db-page__add"
              data-variant="ghost"
              onClick={(e) => setAdding(e.currentTarget)}
            >
              <Icon name="plus" /> {t("database.fields.add")}
            </button>
          ) : null}
        </div>
        {menu ? (
          <Menu
            open
            anchor={menu}
            dir={dir}
            label={t("database.row.actions")}
            itemRole="menuitem"
            items={actions}
            onSelect={(what) => saveInView(act(what))}
            onDismiss={() => setMenu(null)}
          />
        ) : null}
        {adding ? (
          <FieldEditorDialog
            fieldId="new"
            mode="edit"
            anchor={adding}
            onClose={() => setAdding(null)}
          />
        ) : null}
      </div>
    </Modal>
  );
}
