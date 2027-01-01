import { Icon } from "@satrain/react";
import { useEffect, useRef, useState } from "react";
import type { CellValue, Field, Row } from "../model.ts";
import {
  colorForOption,
  commaLocale,
  nextOptionId,
  numberDraft,
  parseNumberInput,
} from "../view/input.ts";
import { safeHref } from "./cell-view.tsx";
import { useDatabaseUI } from "./context.tsx";
import { DatePicker } from "./date-picker.tsx";
import { FilesEditor } from "./files-editor.tsx";
import { OptionPicker } from "./option-picker.tsx";
import { PersonPicker } from "./person-picker.tsx";
import { RelationEditor } from "./relation-picker.tsx";

/** Fields that are edited in a panel beside the cell: the value stays where it is meanwhile. */
export const opensPanel = (field: Field): boolean =>
  ["select", "multiSelect", "relation", "date", "person", "files"].includes(field.type);

/** Whether a field is written with the keyboard, in the cell itself: on a phone Return opens the next one at once, so the keyboard stays. */
export const isTyped = (field: Field): boolean =>
  !opensPanel(field) && field.type !== "checkbox" && field.type !== "rating";

/** Where focus goes after a commit. */
export type CommitMove = "down" | "right" | "left" | "stay";

/** Props of {@link CellEditor}. */
export interface CellEditorProps {
  readonly field: Field;
  readonly value: CellValue;
  /** The row the cell is in (files are saved into it as they arrive). */
  readonly row?: Row | undefined;
  /** Element the editor is attached to (option pickers anchor to it). */
  readonly anchor: HTMLElement | null;
  /** Typing into a selected cell starts the editor with that text instead of the old value. */
  readonly seed?: string | undefined;
  /** `undefined` = nothing changed. */
  readonly onCommit: (value: CellValue | undefined, move: CommitMove) => void;
  readonly onCancel: () => void;
}

const text = (v: CellValue): string =>
  v === null || v === undefined
    ? ""
    : typeof v === "string" || typeof v === "number"
      ? String(v)
      : "";

/**
 * Inline editor for one cell, by field type. Enter commits and moves down, Tab / Shift+Tab commit and move sideways,
 * Escape cancels, blur commits. Values that do not parse (a number field) keep the old value rather than storing
 * garbage. Select-like fields open a picker; checkbox and rating are edited in place by their views.
 */
export function CellEditor(props: CellEditorProps): React.JSX.Element | null {
  const { field } = props;
  if (field.type === "select" || field.type === "multiSelect")
    return <SelectEditor {...props} field={field} />;
  if (field.type === "relation") return <RelationEditor {...props} field={field} />;
  if (field.type === "person") return <PersonPicker {...props} />;
  if (field.type === "files")
    return props.row ? (
      <FilesEditor field={field} row={props.row} anchor={props.anchor} onClose={props.onCancel} />
    ) : null;
  if (field.type === "date") return <DatePicker {...props} field={field} />;
  return <TextEditor {...props} />;
}

/** Fields whose text reads from left to right in every language. */
// module-state-ok: immutable
const LTR: ReadonlySet<string> = new Set(["phone", "url", "email"]);

function TextEditor({
  field,
  value,
  seed,
  onCommit,
  onCancel,
}: CellEditorProps): React.JSX.Element {
  const { t, dir, ctx } = useDatabaseUI();
  const numeric = field.type === "number" || field.type === "rating";
  const percent = field.type === "number" && field.format === "percent";
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(
    seed ?? (typeof value === "number" ? numberDraft(value, percent) : text(value)),
  );
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (seed === undefined) {
      el.setSelectionRange(0, el.value.length, "backward");
      el.scrollLeft = 0; // a value longer than its field shows its start
    } else el.setSelectionRange(el.value.length, el.value.length);
  }, [seed]);
  /** "10" in a percent field is ten percent, with or without its sign. */
  const readNumber = (typed: string): number | null => {
    const n = parseNumberInput(typed, { decimal: commaLocale(ctx.locale) });
    return percent && n !== null && !/[%٪]/.test(typed) ? parseNumberInput(`${n}%`) : n;
  };
  const finish = (move: CommitMove): void => {
    if (done.current) return;
    done.current = true;
    const next = numeric
      ? draft.trim() === ""
        ? null
        : readNumber(draft)
      : draft === ""
        ? null
        : draft;
    if (next === undefined || (field.type === "number" && draft.trim() !== "" && next === null)) {
      onCancel();
      return;
    }
    onCommit(next === (value === undefined ? null : value) ? undefined : next, move);
  };
  const href =
    field.type === "url" || field.type === "email" || field.type === "phone"
      ? safeHref(draft.trim(), field.type)
      : null;
  const input = (
    <input
      ref={ref}
      type="text"
      // A number, a phone number or an address reads from the left in every language, also while it is typed.
      dir={numeric || LTR.has(field.type) ? "ltr" : "auto"}
      className="satrain-db-cell-input"
      aria-label={t("database.cell.editing", { field: field.name })}
      inputMode={
        numeric
          ? "decimal"
          : field.type === "phone"
            ? "tel"
            : field.type === "email"
              ? "email"
              : field.type === "url"
                ? "url"
                : "text"
      }
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish("stay")}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          finish("down");
        } else if (e.key === "Tab") {
          e.preventDefault();
          finish(e.shiftKey ? "left" : "right");
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          done.current = true;
          onCancel();
        }
      }}
      data-dir={dir}
    />
  );
  if (!href) return input;
  return (
    <>
      {input}
      {/* A finger writes where a mouse follows the link, so the link is beside what is written. */}
      <a
        className="satrain-db-cell-go"
        href={href}
        {...(field.type === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        aria-label={t("database.cell.openLink")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => e.stopPropagation()}
      >
        <Icon name="external-link" />
      </a>
    </>
  );
}

function SelectEditor({
  field,
  value,
  seed,
  anchor,
  onCommit,
  onCancel,
}: CellEditorProps & {
  field: Extract<Field, { type: "select" | "multiSelect" }>;
}): React.JSX.Element {
  const ui = useDatabaseUI();
  const multi = field.type === "multiSelect";
  const initial = Array.isArray(value)
    ? value.map(String)
    : typeof value === "string" && value !== ""
      ? [value]
      : [];
  const [selected, setSelected] = useState<readonly string[]>(initial);
  const create = async (label: string): Promise<string | null> => {
    const option = {
      id: nextOptionId(field.options),
      label,
      color: colorForOption(field.options.length),
    };
    await ui.adapter.updateSchema(ui.databaseId, [
      { op: "updateField", field: { ...field, options: [...field.options, option] } },
    ]);
    return option.id;
  };
  const changed = JSON.stringify(selected) !== JSON.stringify(initial);
  return (
    <OptionPicker
      field={field}
      selected={selected}
      anchor={anchor}
      seed={seed}
      onCreate={ui.can("editSchema") ? create : undefined}
      onClose={() =>
        multi && changed ? onCommit(selected.length > 0 ? selected : null, "stay") : onCancel()
      }
      onPick={(id) => {
        if (!multi) {
          onCommit(selected[0] === id ? null : id, "stay");
          return;
        }
        setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
      }}
    />
  );
}
