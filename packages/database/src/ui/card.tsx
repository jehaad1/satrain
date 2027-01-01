import { Icon } from "@satrain/react";
import { useEffect, useRef, useState } from "react";
import type { CellValue, Field, Row } from "../model.ts";
import { cellOf, cellText } from "../values.ts";
import { isImage, pictureUrl } from "../view/file-url.ts";
import { saveInView } from "../view/saves.ts";
import { useDatabaseUI } from "./context.tsx";
import { PropView } from "./prop-view.tsx";
import { SignedImage } from "./signed-image.tsx";

/** The first image of a row, from a files field (image mime / extension) or a URL field. */
export function coverOf(row: Row, field: Field | undefined): string | null {
  if (!field) return null;
  const v = row.values[field.id];
  if (field.type === "files" && Array.isArray(v)) {
    const f = (v as readonly { url: string; mime?: string }[]).find((x) => isImage(x.url, x.mime)); // as-ok: files field
    return f ? pictureUrl(f.url) : null;
  }
  if (field.type === "url" && typeof v === "string" && isImage(v)) return pictureUrl(v);
  return null;
}

/** Props of {@link Card}. */
export interface CardProps {
  readonly row: Row;
  readonly title: Field | undefined;
  readonly fields: readonly Field[];
  readonly cover?: string | null;
  readonly fit?: "cover" | "contain";
  readonly focused: boolean;
  readonly selected?: boolean;
  readonly editingTitle: boolean;
  readonly onFocusCard: () => void;
  readonly onEditTitle: (editing: boolean) => void;
  readonly onPointerDown?: ((e: React.PointerEvent<HTMLElement>) => void) | undefined;
  readonly onKeyDown?: ((e: React.KeyboardEvent<HTMLElement>) => void) | undefined;
  readonly onOpen?: (() => void) | undefined;
  /** Open the card's menu (its button, or a right click). */
  readonly onMenu?: ((anchor: HTMLElement) => void) | undefined;
  /** Its number among the cards (keyboard focus). */
  readonly index?: number;
  /** The view shows covers: a card without a picture keeps the space. */
  readonly hasCover?: boolean;
}

/**
 * One card (board and gallery): title (editable in place), cover, and the chosen properties as read-only cells.
 * The card is a single tab stop (roving by the parent view); Enter opens or edits, F2 edits the title.
 */
export function Card(p: CardProps): React.JSX.Element {
  const ui = useDatabaseUI();
  const { t, ctx, history } = ui;
  const ref = useRef<HTMLElement | null>(null);
  const titleText = p.title ? cellText(p.title, cellOf(p.row, p.title, ctx), ctx) : "";
  const [draft, setDraft] = useState(titleText);
  /** `Esc` was pressed: the field is left without being saved. */
  const dropped = useRef(false);
  useEffect(() => {
    dropped.current = false;
    if (p.editingTitle) setDraft(titleText);
  }, [p.editingTitle, titleText]);
  const commit = (): void => {
    p.onEditTitle(false);
    if (dropped.current) return;
    if (p.title && draft !== titleText)
      saveInView(
        history.updateRow(p.row, { [p.title.id]: (draft === "" ? null : draft) as CellValue }),
      );
  };
  return (
    <article
      ref={ref}
      className="satrain-db-card"
      tabIndex={p.focused ? 0 : -1}
      data-row={p.row.id}
      data-index={p.index}
      aria-label={titleText || t("database.board.cardTitle")}
      {...(p.selected ? { "aria-current": true } : {})}
      onFocus={p.onFocusCard}
      onKeyDown={p.onKeyDown}
      onPointerDown={p.onPointerDown}
      onClick={() => p.onOpen?.()}
      onContextMenu={(e) => {
        if (!p.onMenu || p.editingTitle) return;
        e.preventDefault();
        p.onMenu(ref.current?.querySelector<HTMLElement>("[data-grip]") ?? e.currentTarget);
      }}
    >
      {p.cover ? (
        <SignedImage
          className="satrain-db-card__cover"
          src={p.cover}
          loading="lazy"
          decoding="async"
          data-fit={p.fit ?? "cover"}
        />
      ) : p.hasCover ? (
        <div className="satrain-db-card__cover" data-none="" aria-hidden="true" />
      ) : null}
      <div className="satrain-db-card__body">
        {p.editingTitle ? (
          <input
            className="satrain-db-cell-input"
            // biome-ignore lint/a11y/noAutofocus: editing was explicitly started by the user
            autoFocus
            dir="auto"
            value={draft}
            aria-label={p.title?.name ?? ""}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") commit();
              else if (e.key === "Escape") {
                dropped.current = true;
                p.onEditTitle(false);
                ref.current?.focus();
              }
            }}
          />
        ) : (
          <div className="satrain-db-card__title" dir="auto">
            {titleText || <span className="satrain-db-muted">{t("database.board.cardTitle")}</span>}
          </div>
        )}
        <div className="satrain-db-card__props">
          {p.fields.map((f) => (
            <PropView key={f.id} row={p.row} field={f} className="satrain-db-card__prop" />
          ))}
        </div>
      </div>
      {p.onMenu ? (
        <button
          type="button"
          className="satrain-db-card__more"
          tabIndex={-1}
          aria-label={t("database.row.actions")}
          data-grip=""
          onClick={(e) => {
            e.stopPropagation();
            p.onMenu?.(e.currentTarget);
          }}
        >
          <Icon name="more" />
        </button>
      ) : null}
    </article>
  );
}
