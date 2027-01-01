import { useEffect, useMemo, useState } from "react";
import type { Field, RelativeRange } from "../../model.ts";
import { defaultValue, type valueKind } from "../../view/filter-ui.ts";
import { numberDraft, parseNumberInput } from "../../view/input.ts";
import { Chip } from "../cell-view.tsx";
import { Choice } from "../choice.tsx";
import { useDatabaseUI } from "../context.tsx";
import { DateChoice } from "../date-choice.tsx";
import { useFocusOnMount } from "../hooks.ts";
import { OptionPicker } from "../option-picker.tsx";
import { Person } from "../person.tsx";
import { usePeople } from "../person-picker.tsx";
import { RelationEditor } from "../relation-picker.tsx";

/** The value of a filter condition, in the editor its field and operator need. */
export function ValueEditor({
  field,
  kind,
  value,
  onChange,
  fresh,
}: {
  /** Just added: what is typed goes straight here. */
  fresh: boolean;
  field: Field;
  kind: ReturnType<typeof valueKind>;
  value: unknown;
  onChange: (v: unknown) => void;
}): React.JSX.Element | null {
  const { t } = useDatabaseUI();
  const label = t("database.filter.value");
  const [input, setInput] = useState<HTMLInputElement | null>(null);
  /** What is being typed in a number field: "5." is not a number yet. */
  const [typed, setTyped] = useState<string | null>(null);
  useFocusOnMount(input, fresh);
  switch (kind) {
    case "none":
      return null;
    case "number": {
      // "50" in a percent field is fifty percent, as in its cells.
      const percent = field.type === "number" && field.format === "percent";
      const shown =
        typeof value === "number"
          ? numberDraft(value, percent)
          : typeof value === "string"
            ? value
            : "";
      const input = (
        <input
          className="satrain-db-input"
          type="number"
          dir={percent ? "ltr" : undefined}
          ref={setInput}
          aria-label={label}
          value={shown}
          onChange={(e) => {
            const text = e.target.value;
            setTyped(text);
            onChange(text === "" ? "" : percent ? parseNumberInput(`${text}%`) : Number(text));
          }}
          onBlur={() => setTyped(null)}
        />
      );
      return percent ? (
        <span className="satrain-db-percent">
          {input}
          <span aria-hidden="true" dir="ltr">
            <span>{typed ?? shown}</span>%
          </span>
        </span>
      ) : (
        input
      );
    }
    case "date":
      return (
        <DateChoice
          label={label}
          value={typeof value === "string" ? value.slice(0, 10) : ""}
          onChange={onChange}
        />
      );
    case "option":
    case "options": {
      if (field.type !== "select" && field.type !== "multiSelect") return null;
      const ids = Array.isArray(value)
        ? value.map(String)
        : typeof value === "string" && value !== ""
          ? [value]
          : [];
      return (
        <PickedValue
          label={label}
          empty={ids.length === 0}
          shown={field.options
            .filter((o) => ids.includes(o.id))
            .map((o) => ({ id: o.id, node: <Chip option={o} label={o.label} /> }))}
        >
          {(anchor, close) => (
            <OptionPicker
              field={{ ...field, type: kind === "option" ? "select" : "multiSelect" }}
              selected={ids}
              anchor={anchor}
              onPick={(id) => {
                if (kind === "option") {
                  onChange(ids.includes(id) ? "" : id);
                  close();
                } else onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
              }}
              onClose={close}
            />
          )}
        </PickedValue>
      );
    }
    case "people":
      return <PeopleValueEditor field={field} value={value} onChange={onChange} label={label} />;
    case "rows":
      return field.type === "relation" ? (
        <RowsValueEditor field={field} value={value} onChange={onChange} label={label} />
      ) : null;
    case "relative": {
      const r = (
        typeof value === "object" && value !== null ? value : defaultValue("relative")
      ) as RelativeRange; // as-ok: relative editor value
      return (
        <span className="satrain-db-relative">
          <Choice
            label={label}
            value={r.dir}
            options={[
              { id: "past", label: t("database.within.past") },
              { id: "next", label: t("database.within.next") },
            ]}
            onChange={(to) => onChange({ ...r, dir: to })}
          />
          <input
            className="satrain-db-input"
            type="number"
            min={1}
            max={999}
            aria-label={label}
            value={r.n}
            onChange={(e) => onChange({ ...r, n: Math.max(1, Number(e.target.value) || 1) })}
          />
          <Choice<RelativeRange["unit"]>
            label={label}
            value={r.unit}
            options={(["day", "week", "month", "year"] as const).map((u) => ({
              id: u,
              label: t(`database.unit.${u}` as "database.unit.day", { count: r.n }),
            }))}
            onChange={(unit) => onChange({ ...r, unit })}
          />
        </span>
      );
    }
    default:
      return (
        <input
          className="satrain-db-input"
          type="text"
          dir="auto"
          ref={setInput}
          placeholder={t("database.filter.value")}
          aria-label={label}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

/** The people a filter looks for, picked from those the rows name. */
function PeopleValueEditor({
  field,
  value,
  onChange,
  label,
}: {
  field: Field;
  value: unknown;
  onChange: (v: unknown) => void;
  label: string;
}): React.JSX.Element {
  const { t } = useDatabaseUI();
  const ids = useMemo(() => (Array.isArray(value) ? value.map(String) : []), [value]);
  const options = usePeople(field, ids);
  return (
    <PickedValue
      label={label}
      empty={ids.length === 0}
      shown={options
        .filter((o) => ids.includes(o.id))
        .map((o) => ({ id: o.id, node: <Person id={o.id} name={o.label} /> }))}
    >
      {(anchor, close) => (
        <OptionPicker
          field={{ id: field.id, name: field.name, type: "multiSelect", options }}
          selected={ids}
          anchor={anchor}
          words={{
            find: t("database.filter.findPerson"),
            create: (name) => name,
            none: t("database.cell.noPeople"),
          }}
          show={(o) => <Person id={o.id} name={o.label} />}
          onPick={(id) => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])}
          onClose={close}
        />
      )}
    </PickedValue>
  );
}

/** The linked rows a relation filter looks for. */
function RowsValueEditor({
  field,
  value,
  onChange,
  label,
}: {
  field: Extract<Field, { type: "relation" }>;
  value: unknown;
  onChange: (v: unknown) => void;
  label: string;
}): React.JSX.Element {
  const { t, ctx, titles } = useDatabaseUI();
  const ids = Array.isArray(value) ? value.map(String) : [];
  const idsKey = ids.join("\u0000");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `idsKey` is `ids` by value
  useEffect(() => titles.request(field.target, ids), [titles, field.target, idsKey]);
  return (
    <PickedValue
      label={label}
      empty={ids.length === 0}
      shown={ids.map((id) => ({
        id,
        node: (
          <Chip plain label={ctx.titleOf?.(field.target, id) ?? t("database.cell.linkedRow")} />
        ),
      }))}
    >
      {(anchor, close) => (
        <RelationEditor
          field={{ ...field, multiple: true }}
          value={ids}
          anchor={anchor}
          onCommit={(next) => {
            close();
            if (next !== undefined) onChange(Array.isArray(next) ? next : []);
          }}
          onCancel={close}
        />
      )}
    </PickedValue>
  );
}

/** A value that is picked from a list: what is picked, on a button that opens the list. */
function PickedValue({
  label,
  empty,
  shown,
  children,
}: {
  readonly label: string;
  readonly empty: boolean;
  readonly shown: readonly { readonly id: string; readonly node: React.ReactNode }[];
  readonly children: (anchor: HTMLElement | null, close: () => void) => React.ReactNode;
}): React.JSX.Element {
  const { t } = useDatabaseUI();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={setAnchor}
        type="button"
        className="satrain-db-input satrain-db-picked"
        data-empty={empty ? "" : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="satrain-sr-only">{label}: </span>
        {empty ? t("database.filter.pick") : shown.map((s) => <span key={s.id}>{s.node}</span>)}
      </button>
      {open
        ? children(anchor, () => {
            setOpen(false);
            anchor?.focus({ preventScroll: true });
          })
        : null}
    </>
  );
}
