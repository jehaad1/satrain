import { Icon } from "@satrain/react";
import { useMemo, useState } from "react";
import type { Field, SelectOption } from "../model.ts";
import { foldText } from "../values.ts";
import { saveInView } from "../view/saves.ts";
import { Chip } from "./cell-view.tsx";
import { useDatabaseUI } from "./context.tsx";
import { Panel } from "./panel.tsx";

type OptionField = Extract<Field, { type: "select" | "multiSelect" }>;

/** Props of {@link OptionPicker}. */
export interface OptionPickerProps {
  readonly field: OptionField;
  /** Selected option ids. */
  readonly selected: readonly string[];
  readonly anchor: HTMLElement | null;
  /** Pick / toggle an option. Single select closes afterward (the caller decides). */
  readonly onPick: (id: string) => void;
  /** Create an option from the typed text and pick it; resolves to its id. */
  readonly onCreate?: ((label: string) => Promise<string | null>) | undefined;
  readonly onClose: () => void;
  /** Text the search starts with (typed on the cell). */
  readonly seed?: string | undefined;
  /** Other words than those for options. */
  readonly words?: {
    readonly find: string;
    readonly create: (name: string) => string;
    readonly none: string;
  };
  /** Another look than a chip. */
  readonly show?: (option: SelectOption) => React.ReactNode;
}

/**
 * Select / multi-select chooser: a searchable listbox with "Create “text”". Arrow keys move, Enter picks, Escape closes
 * (focus returns to the cell). Options whose ids were removed from the field are not listed, but stay on the cell.
 */
export function OptionPicker({
  field,
  selected,
  anchor,
  onPick,
  onCreate,
  onClose,
  seed,
  words,
  show = (o) => <Chip option={o} label={o.label} />,
}: OptionPickerProps): React.JSX.Element | null {
  const { t, ctx, dir } = useDatabaseUI();
  const [query, setQuery] = useState(seed ?? "");
  const [active, setActive] = useState(0);
  const find =
    words?.find ?? t(onCreate ? "database.cell.findOption" : "database.filter.findOption");
  const needle = foldText(query.trim(), ctx.locale);
  const shown = useMemo(
    () =>
      field.options.filter((o) => needle === "" || foldText(o.label, ctx.locale).includes(needle)),
    [field.options, needle, ctx.locale],
  );
  const exact = field.options.some((o) => foldText(o.label, ctx.locale) === needle);
  const canCreate = onCreate !== undefined && query.trim() !== "" && !exact;
  const count = shown.length + (canCreate ? 1 : 0);
  const choose = async (index: number): Promise<void> => {
    const option: SelectOption | undefined = shown[index];
    if (option) onPick(option.id);
    else if (canCreate && onCreate) {
      const id = await onCreate(query.trim());
      if (id) onPick(id);
    }
    setQuery("");
  };
  const listId = `satrain-db-options-${field.id}`;
  return (
    <Panel anchor={anchor} dir={dir} label={field.name} onDismiss={onClose}>
      <div className="satrain-db-picker">
        <input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={count > 0 ? `${listId}-${active}` : undefined}
          className="satrain-db-input"
          value={query}
          placeholder={find}
          aria-label={find}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) =>
                count === 0 ? 0 : (a + (e.key === "ArrowDown" ? 1 : -1) + count) % count,
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              saveInView(choose(active));
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }
          }}
        />
        <div
          role="listbox"
          id={listId}
          aria-multiselectable={field.type === "multiSelect"}
          className="satrain-db-picker__list"
        >
          {shown.map((o, i) => (
            <div
              key={o.id}
              role="option"
              id={`${listId}-${i}`}
              aria-selected={selected.includes(o.id)}
              tabIndex={-1}
              className="satrain-db-picker__item"
              data-active={i === active ? "" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => saveInView(choose(i))}
              onKeyDown={undefined}
            >
              {show(o)}
              {selected.includes(o.id) ? <Icon name="check" /> : null}
            </div>
          ))}
          {canCreate ? (
            <div
              role="option"
              id={`${listId}-${shown.length}`}
              aria-selected="false"
              tabIndex={-1}
              className="satrain-db-picker__item"
              data-active={active === shown.length ? "" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => saveInView(choose(shown.length))}
              onKeyDown={undefined}
            >
              {words?.create(query.trim()) ??
                t("database.cell.createOption", { name: query.trim() })}
            </div>
          ) : null}
          {count === 0 ? (
            <div className="satrain-db-picker__empty">
              {words?.none ?? t("database.cell.noOptions")}
            </div>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}
