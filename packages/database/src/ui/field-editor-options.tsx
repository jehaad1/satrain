import { IconButton } from "@satrain/react";
import { useState } from "react";
import type { ColorToken, Field, SelectOption } from "../model.ts";
import { colorForOption, nextOptionId } from "../view/input.ts";
import { AddButton } from "./add-button.tsx";
import { Choice } from "./choice.tsx";
import { useDatabaseUI } from "./context.tsx";

const COLORS: readonly ColorToken[] = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "sky",
  "blue",
  "indigo",
  "purple",
  "magenta",
  "pink",
];

/** A field without the options nobody named. */
export const withoutBlankOptions = (field: Field): Field =>
  field.type === "select" || field.type === "multiSelect"
    ? { ...field, options: field.options.filter((o) => o.label.trim() !== "") }
    : field;

/** The options of a select field: a color and a name each; Enter goes on to the next one. */
export function OptionsEditor({
  options,
  onChange,
}: {
  readonly options: readonly SelectOption[];
  readonly onChange: (next: readonly SelectOption[]) => void;
}): React.JSX.Element {
  const { t } = useDatabaseUI();
  const [added, setAdded] = useState<string | null>(null);
  const change = (id: string, patch: Partial<SelectOption>): void =>
    onChange(options.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  const add = (): void => {
    const id = nextOptionId(options);
    setAdded(id);
    onChange([...options, { id, label: "", color: colorForOption(options.length) }]);
  };
  // A color that is no longer offered stays on the options that have it.
  const colorsOf = (own: ColorToken | undefined): readonly ColorToken[] =>
    own && !COLORS.includes(own) ? [...COLORS, own] : COLORS;
  return (
    <fieldset className="satrain-db-field">
      <legend>{t("database.field.options")}</legend>
      {options.map((o) => (
        <div key={o.id} className="satrain-db-option-row">
          <Choice<ColorToken>
            label={t("database.field.color")}
            value={o.color}
            swatch={o.color}
            swatchOnly
            options={colorsOf(o.color).map((c) => ({
              id: c,
              label: t(`database.color.${c}` as "database.color.gray"),
              icon: (
                <span className="satrain-db-choice__swatch" data-color={c} aria-hidden="true" />
              ),
            }))}
            onChange={(color) => change(o.id, { color })}
          />
          <input
            className="satrain-db-input"
            aria-label={t("database.field.optionName")}
            // biome-ignore lint/a11y/noAutofocus: the line was just added to be named
            autoFocus={o.id === added}
            value={o.label}
            onChange={(e) => change(o.id, { label: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (o.label.trim() !== "") add();
            }}
          />
          <IconButton
            icon="x"
            label={t("database.field.removeOption")}
            onClick={() => onChange(options.filter((x) => x.id !== o.id))}
          />
        </div>
      ))}
      <AddButton label={t("database.field.addOption")} onClick={add} />
    </fieldset>
  );
}
