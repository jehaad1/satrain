import { useMemo, useState } from "react";
import type { CellValue, Field, SelectOption } from "../model.ts";
import { cellOf } from "../values.ts";
import { useDatabaseUI } from "./context.tsx";
import { useRows } from "./hooks.ts";
import { OptionPicker } from "./option-picker.tsx";
import { Person } from "./person.tsx";

/** Rows that are looked through for people. */
// module-state-ok: never written to
const PEOPLE_QUERY = { limit: 500 } as const;

/** The people of a cell: one is stored as a text, several as a list. */
export const peopleOf = (value: CellValue | undefined): readonly string[] =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === "string" && value !== ""
      ? [value]
      : [];

/** Everyone the rows name in a field of people (or in `field`), the most frequent first, with `also` before them. */
export function usePeople(field: Field, also: readonly string[]): readonly SelectOption[] {
  const { adapter, databaseId, fields, ctx } = useDatabaseUI();
  const { page } = useRows(adapter, databaseId, PEOPLE_QUERY);
  const known = useMemo(() => {
    const columns = [field, ...fields.filter((f) => f.type === "person" && f.id !== field.id)];
    const count = new Map<string, number>();
    for (const row of page?.rows ?? [])
      for (const f of columns)
        for (const who of peopleOf(cellOf(row, f, ctx) as CellValue))
          count.set(who, (count.get(who) ?? 0) + 1); // as-ok: people are not computed
    return [...count].sort((a, b) => b[1] - a[1]).map(([who]) => who);
  }, [page, fields, field, ctx]);
  return useMemo(
    () =>
      [...new Set([...also, ...known])].map((id) => ({
        id,
        label: ctx.nameOf?.(id) ?? id,
        color: "gray" as const,
      })),
    [also, known, ctx],
  );
}

/** Pick people from those the database knows, or type a new name. */
export function PersonPicker({
  field,
  value,
  seed,
  anchor,
  onCommit,
  onCancel,
}: {
  readonly field: Field;
  readonly value: CellValue;
  readonly seed?: string | undefined;
  readonly anchor: HTMLElement | null;
  readonly onCommit: (value: CellValue | undefined, move: "stay") => void;
  readonly onCancel: () => void;
}): React.JSX.Element {
  const { t } = useDatabaseUI();
  const [before] = useState(() => peopleOf(value));
  const [picked, setPicked] = useState(before);
  const options = usePeople(
    field,
    useMemo(() => [...before, ...picked], [before, picked]),
  );
  const changed = JSON.stringify(picked) !== JSON.stringify(before);
  return (
    <OptionPicker
      field={{ id: field.id, name: field.name, type: "multiSelect", options }}
      selected={picked}
      anchor={anchor}
      seed={seed}
      words={{
        find: t("database.cell.findPerson"),
        create: (name) => t("database.cell.addPerson", { name }),
        none: t("database.cell.noPeople"),
      }}
      show={(o) => <Person id={o.id} name={o.label} />}
      onCreate={(name) => Promise.resolve(name)}
      onPick={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
      onClose={() => {
        if (!changed) onCancel();
        else if (picked.length === 0) onCommit(null, "stay");
        // A single name keeps the form it had.
        else
          onCommit(
            picked.length === 1 && !Array.isArray(value) ? (picked[0] ?? null) : picked,
            "stay",
          );
      }}
    />
  );
}
