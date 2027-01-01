import { Drawing } from "@satrain/react";
import type { FieldType } from "../model.ts";
import { FIELD_ICONS } from "./field-icons.ts";

/** The drawing of a field type (decorative: the field's name says the rest). */
export function FieldIcon({ type }: { readonly type: FieldType }): React.JSX.Element {
  return (
    <Drawing name={`field-${type}`} path={FIELD_ICONS[type]} className="satrain-db-field-icon" />
  );
}

/** A pencil, for renaming. */
export function RenameIcon(): React.JSX.Element {
  return (
    <Drawing name="field-rename" path={FIELD_ICONS.rename} className="satrain-db-field-icon" />
  );
}
