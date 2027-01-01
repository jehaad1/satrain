import { useContext, useEffect } from "react";
import type { CellValue, DateValue, Field, SelectOption } from "../model.ts";
import {
  cellText,
  dateText,
  type FormulaErrorValue,
  isEmpty,
  isFormulaError,
  readsLtr,
  type ValueContext,
} from "../values.ts";
import { isImage } from "../view/file-url.ts";
import { DatabaseUIContext, type UserLookup } from "./context.tsx";
import { FileThumb } from "./file-thumb.tsx";
import { Person } from "./person.tsx";
import { Star } from "./star.tsx";
import { filesOf } from "./use-attach.ts";

/** Only web-safe link schemes are ever made clickable (a `javascript:` URL in a cell is plain text). */
export function safeHref(value: string, kind: "url" | "email" | "phone"): string | null {
  const v = value.trim();
  if (kind === "email") return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v) ? `mailto:${v}` : null;
  if (kind === "phone")
    return /^\+?[\d\s().-]{3,}$/.test(v) ? `tel:${v.replace(/[^\d+]/g, "")}` : null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

/** A colored chip for a select option (color = palette token, never a literal color). */
export function Chip({
  option,
  label,
  plain,
}: {
  readonly option?: SelectOption;
  readonly label: string;
  /** Not one of a field's options (a group of a checkbox): nothing was removed. */
  readonly plain?: boolean;
}): React.JSX.Element {
  return (
    <span
      className="satrain-db-chip"
      data-color={option?.color ?? "gray"}
      {...(option || plain ? {} : { "data-removed": "" })}
    >
      <bdi dir="auto">{label}</bdi>
    </span>
  );
}

type FailedKey = `database.cell.failed.${
  | "formula"
  | "field"
  | "type"
  | "zero"
  | "number"
  | "cycle"
  | "limit"}`;

/** What a failed formula says in its cell, by failure code (the code itself is for `values.ts`, not for people). */
const FAILED: Readonly<Record<string, FailedKey>> = {
  "#REF": "database.cell.failed.field",
  "#TYPE": "database.cell.failed.type",
  "#DIV/0": "database.cell.failed.zero",
  "#NUM": "database.cell.failed.number",
  "#CYCLE": "database.cell.failed.cycle",
  "#LIMIT": "database.cell.failed.limit",
};

/** Props of {@link CellView}. */
export interface CellViewProps {
  readonly field: Field;
  readonly value: CellValue | FormulaErrorValue;
  readonly ctx: ValueContext;
  readonly t: (
    key:
      | "database.cell.removedOption"
      | "database.cell.error"
      | FailedKey
      | "database.cell.openLink"
      | "database.cell.yes"
      | "database.cell.no"
      | "database.cell.rating"
      | "database.cell.files"
      | "database.cell.linkedRow"
      | "database.cell.relation",
    params?: Record<string, string | number>,
  ) => string;
  readonly users?: UserLookup | undefined;
  /** Toggle handler for checkboxes (read-only displays omit it). */
  readonly onToggle?: (() => void) | undefined;
}

/**
 * Read-only rendering of one cell value, by field type. Pure presentation: editing lives in `CellEditor`. Never
 * renders HTML from data (everything is text), links are scheme-checked, a failed formula says why in a few plain words.
 */
export function CellView({
  field,
  value,
  ctx,
  t,
  users,
  onToggle,
}: CellViewProps): React.JSX.Element | null {
  if (isFormulaError(value)) {
    const reason = t(FAILED[value.error] ?? "database.cell.failed.formula");
    return (
      <span
        className="satrain-db-error"
        data-error={value.error}
        role="img"
        aria-label={t("database.cell.error", { code: reason })}
      >
        {reason}
      </span>
    );
  }
  if (field.type === "checkbox")
    return (
      <button
        type="button"
        role="checkbox"
        tabIndex={-1}
        className="satrain-db-check"
        aria-checked={value === true}
        aria-label={field.name}
        {...(value === true ? { "data-checked": "" } : {})}
        disabled={!onToggle}
        onClick={(e) => {
          e.stopPropagation();
          onToggle?.();
        }}
      >
        {value === true ? "✓" : ""}
      </button>
    );
  if (isEmpty(value)) return null;
  switch (field.type) {
    case "select": {
      const id = String(value);
      const option = field.options.find((o) => o.id === id);
      return (
        <Chip
          {...(option ? { option } : {})}
          label={option ? option.label : t("database.cell.removedOption", { name: id })}
        />
      );
    }
    case "multiSelect":
      return (
        <span className="satrain-db-chips">
          {(Array.isArray(value) ? value : []).map((raw) => {
            const id = String(raw);
            const option = field.options.find((o) => o.id === id);
            return (
              <Chip
                key={id}
                {...(option ? { option } : {})}
                label={option ? option.label : t("database.cell.removedOption", { name: id })}
              />
            );
          })}
        </span>
      );
    case "relation":
      return (
        <RelationChips
          target={field.target}
          ids={(Array.isArray(value) ? value : []).map(String)}
          ctx={ctx}
          t={t}
        />
      );
    case "rating": {
      const max = field.max ?? 5;
      const n = typeof value === "number" ? Math.max(0, Math.min(max, Math.round(value))) : 0;
      return (
        <span
          className="satrain-db-rating"
          role="img"
          aria-label={t("database.cell.rating", { value: n, max })}
        >
          {Array.from({ length: max }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: stars have no other name than their place
            <Star key={i} on={i < n} />
          ))}
        </span>
      );
    }
    case "url":
    case "email":
    case "phone": {
      const text = String(value);
      const href = safeHref(text, field.type);
      return href ? (
        <a
          className="satrain-db-link"
          dir="ltr"
          href={href}
          {...(field.type === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          data-tip={t("database.cell.openLink")}
          onClick={(e) => e.stopPropagation()}
        >
          {text}
        </a>
      ) : (
        <span dir="ltr">{text}</span>
      );
    }
    case "person":
    case "createdBy":
    case "updatedBy": {
      const people = (Array.isArray(value) ? value : [value]).map((raw) => {
        const id = String(raw);
        const name = users?.(id)?.name ?? id;
        return <Person key={id} id={id} name={name} />;
      });
      return people.length > 1 ? (
        <span className="satrain-db-people">{people}</span>
      ) : (
        (people[0] ?? null)
      );
    }
    case "files": {
      const files = filesOf(value);
      return (
        <span
          className="satrain-db-filerow"
          role="group"
          aria-label={t("database.cell.files", { count: files.length })}
        >
          {files.map((f, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same file can be there twice
            <span key={i} className="satrain-db-file" data-tip={f.name}>
              <FileThumb file={f} />
              {isImage(f.url, f.mime) ? (
                <span className="satrain-sr-only">{f.name}</span>
              ) : (
                <bdi>{f.name}</bdi>
              )}
            </span>
          ))}
        </span>
      );
    }
    case "date":
    case "createdAt":
    case "updatedAt":
      return (
        <span>
          {dateText(
            value as DateValue | string,
            ctx.locale,
            field.type === "date" ? field.includeTime === true : true,
          )}
        </span>
      ); // as-ok: date field values
    case "formula":
      if (typeof value === "boolean")
        return <span>{t(value ? "database.cell.yes" : "database.cell.no")}</span>;
      return <span dir={readsLtr(field) ? "ltr" : "auto"}>{cellText(field, value, ctx)}</span>;
    default:
      return <span dir={readsLtr(field) ? "ltr" : "auto"}>{cellText(field, value, ctx)}</span>;
  }
}

/**
 * Linked rows as chips with their titles (never ids). Titles are fetched lazily through the database UI's cache when
 * there is one; outside a provider (static renders) the context's `titleOf` answers.
 */
function RelationChips({
  target,
  ids,
  ctx,
  t,
}: {
  readonly target: string;
  readonly ids: readonly string[];
  readonly ctx: ValueContext;
  readonly t: CellViewProps["t"];
}): React.JSX.Element {
  const ui = useContext(DatabaseUIContext);
  const request = ui?.titles.request;
  const key = ids.join("\u0000");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is `ids` by value
  useEffect(() => request?.(target, ids), [request, target, key]);
  return (
    <span
      className="satrain-db-chips"
      role="group"
      aria-label={t("database.cell.relation", { count: ids.length })}
    >
      {ids.map((id) => {
        const title = ctx.titleOf?.(target, id);
        return (
          <span key={id} className="satrain-db-chip satrain-db-chip--row" data-color="gray">
            <bdi dir="auto">{title ?? t("database.cell.linkedRow")}</bdi>
          </span>
        );
      })}
    </span>
  );
}
