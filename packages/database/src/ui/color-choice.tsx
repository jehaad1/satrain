import { colorFieldOf, colorFieldsOf } from "../view/tint.ts";
import { ChoiceField } from "./choice.tsx";
import { useDatabaseUI } from "./context.tsx";

/** Which field gives events and bars their colors (in a view's options). Nothing to choose, nothing shown. */
export function ColorChoice({
  onSet,
}: {
  readonly onSet: (key: string, value: unknown) => void;
}): React.JSX.Element | null {
  const { t, view, fields } = useDatabaseUI();
  const all = colorFieldsOf(fields);
  if (all.length === 0) return null;
  return (
    <ChoiceField
      label={t("database.view.colorField")}
      value={colorFieldOf(view, fields)?.id ?? ""}
      options={[
        { id: "", label: t("database.chart.none") },
        ...all.map((f) => ({ id: f.id, label: f.name })),
      ]}
      onChange={(id) => onSet("colorField", id)}
    />
  );
}
