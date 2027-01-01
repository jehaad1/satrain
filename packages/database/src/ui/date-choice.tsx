import { useMemo, useState } from "react";
import type { Field } from "../model.ts";
import { dateText } from "../values.ts";
import { useDatabaseUI } from "./context.tsx";
import { DatePicker } from "./date-picker.tsx";

/** A day (`YYYY-MM-DD`, `""` for none) shown as a field that opens the date picker. */
export function DateChoice({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (day: string) => void;
}): React.JSX.Element {
  const { t, ctx } = useDatabaseUI();
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const field = useMemo<Extract<Field, { type: "date" }>>(
    () => ({ id: "day", name: label, type: "date" }),
    [label],
  );
  const close = (): void => {
    setOpen(false);
    button?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={setButton}
        type="button"
        className="satrain-db-input satrain-db-date-choice"
        data-empty={value === "" ? "" : undefined}
        aria-label={value ? `${label}: ${dateText(value, ctx.locale, false)}` : label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {value ? dateText(value, ctx.locale, false) : t("database.date.pick")}
      </button>
      {open ? (
        <DatePicker
          field={field}
          value={value || null}
          anchor={button}
          onCommit={(next) => {
            close();
            if (next !== undefined) onChange(typeof next === "string" ? next.slice(0, 10) : "");
          }}
          onCancel={close}
        />
      ) : null}
    </>
  );
}
