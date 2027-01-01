import { Icon } from "@satrain/react";
import { useState } from "react";
import type { Field } from "../model.ts";
import { FieldMenu } from "./field-menu.tsx";
import { useNestedMenu } from "./panel.tsx";

/** A quiet "+ Add ..." line at the end of a list in a panel. */
export function AddButton({
  label,
  onClick,
  buttonRef,
  menu,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly buttonRef?: (el: HTMLButtonElement | null) => void;
  /** Whether its menu is open (when it opens one). */
  readonly menu?: boolean;
}): React.JSX.Element {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="satrain-btn satrain-db-add"
      {...(menu === undefined ? {} : { "aria-haspopup": "menu", "aria-expanded": menu })}
      onClick={onClick}
    >
      <Icon name="plus" />
      {label}
    </button>
  );
}

/** {@link AddButton} that asks for a field first. */
export function AddFieldButton({
  label,
  fields,
  onPick,
}: {
  readonly label: string;
  readonly fields: readonly Field[];
  readonly onPick: (field: Field) => void;
}): React.JSX.Element {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const nested = useNestedMenu();
  const show = (on: boolean): void => {
    nested(on);
    setOpen(on);
  };
  return (
    <>
      <AddButton buttonRef={setAnchor} label={label} menu={open} onClick={() => show(!open)} />
      {open ? (
        <FieldMenu
          anchor={anchor}
          label={label}
          fields={fields}
          onPick={(field) => {
            show(false);
            onPick(field);
          }}
          onClose={() => {
            show(false);
            anchor?.focus();
          }}
        />
      ) : null}
    </>
  );
}
