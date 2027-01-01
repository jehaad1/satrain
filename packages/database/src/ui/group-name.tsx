import type { Field } from "../model.ts";
import { CellView, Chip } from "./cell-view.tsx";
import { useDatabaseUI } from "./context.tsx";
import { groupLabel } from "./group-label.ts";

/** Fields whose groups are headed by what their cells show: stars, a person with their picture. */
// module-state-ok: immutable
const SHOWN: ReadonlySet<string> = new Set(["rating", "person", "createdBy", "updatedBy"]);

/** What stands over a group in every view: the choice in its color, stars, a person, or the value in words. */
export function GroupName({
  field,
  of,
}: {
  readonly field: Field | undefined;
  /** The key of the group. */
  readonly of: string | null;
}): React.JSX.Element {
  const { t, ctx, users } = useDatabaseUI();
  const label = groupLabel(field, of, t, ctx);
  const option = field && "options" in field ? field.options.find((o) => o.id === of) : undefined;
  if (option) return <Chip option={option} label={label} />;
  if (field && of !== null && SHOWN.has(field.type))
    return (
      <CellView
        field={field}
        value={field.type === "rating" ? Number(of) : of}
        ctx={ctx}
        t={t}
        users={users}
      />
    );
  return (
    <span className="satrain-db-group__name" data-none={of === null ? "" : undefined} dir="auto">
      {label}
    </span>
  );
}
