import { useEffect, useRef, useState } from "react";
import { saveInView } from "../view/saves.ts";
import { useDatabaseUI } from "./context.tsx";

/**
 * The name of the database. A press turns it into a field: `Enter` keeps the new name and `Esc` the old one. A database
 * that was just made opens with the field ready to type in.
 */
export function DatabaseTitle({
  fresh,
  onDone,
}: {
  /** Start with the name being typed. */
  readonly fresh: boolean;
  /** The person finished naming a new database with `Enter`. */
  readonly onDone: () => void;
}): React.JSX.Element {
  const { schema, t, can, adapter, databaseId } = useDatabaseUI();
  const [draft, setDraft] = useState<string | null>(fresh ? schema.name : null);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const isNew = useRef(fresh);
  const editable = can("editSchema");
  const name = schema.name || t("database.untitled");
  const editing = draft !== null;
  useEffect(() => {
    const at = field.current;
    if (!editing || !at) return;
    // A block that is selected in the page is asleep; its new name is what the person types next.
    const asleep = at.closest<HTMLElement>("[inert]");
    if (asleep) asleep.inert = false;
    // A new one may be under the keyboard of a phone; the name that was pressed is on the screen.
    at.focus({ preventScroll: !isNew.current });
  }, [editing]);
  const finish = (keep: boolean): void => {
    if (draft === null) return;
    const next = draft.trim();
    setDraft(null);
    if (keep && next !== schema.name)
      saveInView(adapter.updateSchema(databaseId, [{ op: "rename", name: next }]));
  };
  if (!editable)
    return (
      <span className="satrain-db__name" dir="auto">
        {name}
      </span>
    );
  if (draft === null)
    return (
      <button
        ref={button}
        type="button"
        className="satrain-db__name"
        dir="auto"
        data-empty={schema.name ? undefined : ""}
        data-tip={t("database.rename")}
        onClick={() => setDraft(schema.name)}
      >
        {name}
      </button>
    );
  return (
    <input
      ref={field}
      className="satrain-db__name satrain-db__name--edit"
      dir="auto"
      aria-label={t("database.name")}
      placeholder={t("database.untitled")}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
        e.preventDefault();
        e.stopPropagation();
        finish(e.key === "Enter");
        if (isNew.current && e.key === "Enter") onDone();
        else requestAnimationFrame(() => button.current?.focus());
        isNew.current = false;
      }}
    />
  );
}
