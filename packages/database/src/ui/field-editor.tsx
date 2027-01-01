import { useEditorContext } from "@satrain/react";
import { useMemo, useState } from "react";
import { previewConversion } from "../convert.ts";
import { validateFormula } from "../formula/index.ts";
import type { Field, FieldId, FieldType, SchemaOp } from "../model.ts";
import { saveInView } from "../view/saves.ts";
import { ChoiceField } from "./choice.tsx";
import { useDatabaseUI } from "./context.tsx";
import { OptionsEditor, withoutBlankOptions } from "./field-editor-options.tsx";
import { RelationFields, RollupFields } from "./field-editor-relations.tsx";
import { FieldIcon } from "./field-icon.tsx";
import { FormulaEditor } from "./formula-editor.tsx";
import { useRows } from "./hooks.ts";
import { Panel } from "./panel.tsx";

/** Types a person can pick for a field (metadata fields are created by their own menu entries). */
export const PICKABLE_TYPES: readonly FieldType[] = [
  "text",
  "number",
  "select",
  "multiSelect",
  "date",
  "checkbox",
  "url",
  "email",
  "phone",
  "person",
  "files",
  "rating",
  "formula",
  "relation",
  "rollup",
  "createdAt",
  "updatedAt",
  "createdBy",
  "updatedBy",
];
/** A default field of a type (used when the type changes in the editor). */
export function blankField(id: FieldId, name: string, type: FieldType, previous?: Field): Field {
  switch (type) {
    case "select":
    case "multiSelect":
      return {
        id,
        name,
        type,
        options:
          previous && (previous.type === "select" || previous.type === "multiSelect")
            ? previous.options
            : [],
      };
    case "number":
      return { id, name, type, format: "plain" };
    case "date":
      return { id, name, type };
    case "rating":
      return { id, name, type, max: 5 };
    case "formula":
      return { id, name, type, expression: "", resultType: "text" };
    case "relation":
      return { id, name, type, target: "", multiple: true };
    case "rollup":
      return { id, name, type, relation: "", field: "", fn: "count" };
    default:
      return { id, name, type } as Field; // as-ok: simple types carry no extra keys
  }
}

/** What a new field is called until somebody names it: its type, counted where that name is taken. */
function freeName(type: string, fields: readonly Field[]): string {
  const taken = new Set(fields.map((f) => f.name));
  let name = type;
  for (let n = 2; taken.has(name); n++) name = `${type} ${n}`;
  return name;
}

/** Props of {@link FieldEditorDialog}. */
export interface FieldEditorDialogProps {
  /** `"new"` creates a field. */
  readonly fieldId: FieldId;
  readonly mode: "edit" | "delete";
  readonly anchor: HTMLElement | null;
  readonly onClose: () => void;
}

/**
 * Create / edit / delete a field. Changing the type of a field that has values shows what would be lost and offers
 * "Convert" or "Clear values" before anything is written; the adapter applies the change atomically.
 */
export function FieldEditorDialog({
  fieldId,
  mode,
  anchor,
  onClose,
}: FieldEditorDialogProps): React.JSX.Element {
  const ui = useDatabaseUI();
  const { t, dir, fields, adapter, databaseId, ctx } = ui;
  const original = fields.find((f) => f.id === fieldId);
  const isNew = fieldId === "new";
  const { memory } = useEditorContext();
  // What was filled in before the panel was closed is there again, until it is saved or canceled (EC-OVL-21).
  const about = `field:${databaseId}:${fieldId}`;
  const [draft, change] = useState<Field>(() => {
    const kept = memory?.drafts.get(about);
    if (kept) return JSON.parse(kept) as Field; // as-ok: written below, from a field
    return original ?? blankField(`f${Date.now().toString(36)}`, "", "text");
  });
  const setDraft = (next: Field): void => {
    change(next);
    memory?.drafts.set(about, JSON.stringify(next));
  };
  const done = (): void => {
    memory?.drafts.delete(about);
    onClose();
  };
  const [pending, setPending] = useState<{ draft: Field } | null>(null);
  const { page } = useRows(adapter, databaseId, { limit: 1000 });
  const typeChanged = !!original && original.type !== draft.type;
  const preview = useMemo(
    () =>
      typeChanged && original && page ? previewConversion(page.rows, original, draft, ctx) : null,
    [typeChanged, original, draft, page, ctx],
  );
  const error =
    draft.type === "formula" ? validateFormula(draft.expression, fields, draft.id) : null;
  // A relation without a target and a rollup without its relation / property cannot be saved.
  const incomplete =
    (draft.type === "relation" && draft.target === "") ||
    (draft.type === "rollup" && (draft.relation === "" || draft.field === ""));
  const typeName = (type: FieldType): string =>
    t(`database.field.type.${type}` as "database.field.type.text"); // as-ok: every type has its name
  const own = isNew ? freeName(typeName(draft.type), fields) : "";
  const name = draft.name.trim() === "" ? own : draft.name;
  const run = async (ops: readonly SchemaOp[]): Promise<void> => {
    await adapter.updateSchema(databaseId, ops);
    done();
  };

  if (mode === "delete" && original)
    return (
      <Panel anchor={anchor} dir={dir} label={t("database.field.delete")} onDismiss={onClose}>
        <div className="satrain-db-dialog">
          <p>{t("database.field.deleteConfirm", { name: original.name })}</p>
          <div className="satrain-db-dialog__actions">
            <button type="button" className="satrain-btn" onClick={onClose}>
              {t("database.cancel")}
            </button>
            <button
              type="button"
              className="satrain-btn"
              data-variant="primary"
              onClick={() => saveInView(run([{ op: "deleteField", id: original.id }]))}
            >
              {t("database.field.delete")}
            </button>
          </div>
        </div>
      </Panel>
    );

  const save = (convert: "convert" | "clear" | undefined): void => {
    const ops: SchemaOp[] = [];
    const field = withoutBlankOptions(draft);
    if (isNew) {
      ops.push({ op: "addField", field: { ...field, name } });
      ui.addedField.current = field.id;
    } else {
      if (original && original.name !== draft.name)
        ops.push({ op: "renameField", id: draft.id, name: draft.name });
      ops.push({ op: "updateField", field, ...(convert ? { convert } : {}) });
    }
    saveInView(run(ops));
  };
  if (pending && preview)
    return (
      <Panel
        anchor={anchor}
        dir={dir}
        label={t("database.field.convertTitle")}
        onDismiss={() => setPending(null)}
      >
        <div className="satrain-db-dialog">
          <p className="satrain-db-dialog__title">{t("database.field.convertTitle")}</p>
          <p>
            {t("database.field.convertBody", {
              converted: preview.converted,
              total: preview.total,
              lost: preview.lost,
            })}
          </p>
          {preview.examples.length > 0 ? (
            <p className="satrain-db-muted">{preview.examples.join(" · ")}</p>
          ) : null}
          <div className="satrain-db-dialog__actions">
            <button type="button" className="satrain-btn" onClick={() => setPending(null)}>
              {t("database.cancel")}
            </button>
            <button type="button" className="satrain-btn" onClick={() => save("clear")}>
              {t("database.field.clear")}
            </button>
            <button
              type="button"
              className="satrain-btn"
              data-variant="primary"
              onClick={() => save("convert")}
            >
              {t("database.field.convert")}
            </button>
          </div>
        </div>
      </Panel>
    );

  return (
    <Panel
      anchor={anchor}
      dir={dir}
      label={t(isNew ? "database.fields.add" : "database.field.edit")}
      onDismiss={onClose}
    >
      <form
        className="satrain-db-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (error || incomplete || name === "") return;
          if (preview && preview.total > 0) setPending({ draft });
          else save(undefined);
        }}
      >
        <label className="satrain-db-field">
          <span>{t("database.field.name")}</span>
          <input
            className="satrain-db-input"
            value={draft.name}
            placeholder={own}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <ChoiceField<FieldType>
          label={t("database.field.type")}
          value={draft.type}
          options={PICKABLE_TYPES.map((ty) => ({
            id: ty,
            label: typeName(ty),
            icon: <FieldIcon type={ty} />,
          }))}
          onChange={(ty) => setDraft(blankField(draft.id, draft.name, ty, draft))}
        />
        {draft.type === "select" || draft.type === "multiSelect" ? (
          <OptionsEditor
            options={draft.options}
            onChange={(options) => setDraft({ ...draft, options })}
          />
        ) : null}
        {draft.type === "number" ? (
          <div className="satrain-db-field-row">
            <ChoiceField
              label={t("database.field.format")}
              value={draft.format ?? "plain"}
              options={(["plain", "currency", "percent", "scientific"] as const).map((f) => ({
                id: f,
                label: t(`database.field.format.${f}` as "database.field.format.plain"),
              }))}
              onChange={(format) => setDraft({ ...draft, format })}
            />
            <label className="satrain-db-field">
              <span>{t("database.field.precision")}</span>
              <input
                className="satrain-db-input"
                type="number"
                min={0}
                max={10}
                value={draft.precision ?? ""}
                onChange={(e) => {
                  const { precision: _p, ...rest } = draft;
                  setDraft(
                    e.target.value === ""
                      ? rest
                      : { ...rest, precision: Math.max(0, Math.min(10, Number(e.target.value))) },
                  );
                }}
              />
            </label>
            {draft.format === "currency" ? (
              <label className="satrain-db-field">
                <span>{t("database.field.currency")}</span>
                <input
                  className="satrain-db-input"
                  maxLength={3}
                  value={draft.currency ?? "USD"}
                  onChange={(e) =>
                    setDraft({ ...draft, currency: e.target.value.toUpperCase().slice(0, 3) })
                  }
                />
              </label>
            ) : null}
          </div>
        ) : null}
        {draft.type === "date" ? (
          <>
            <label className="satrain-db-check-row">
              <input
                type="checkbox"
                checked={draft.includeTime === true}
                onChange={(e) => setDraft({ ...draft, includeTime: e.target.checked })}
              />{" "}
              {t("database.field.includeTime")}
            </label>
            <label className="satrain-db-check-row">
              <input
                type="checkbox"
                checked={draft.range === true}
                onChange={(e) => setDraft({ ...draft, range: e.target.checked })}
              />{" "}
              {t("database.field.range")}
            </label>
          </>
        ) : null}
        {draft.type === "rating" ? (
          <label className="satrain-db-field">
            <span>{t("database.field.max")}</span>
            <input
              className="satrain-db-input"
              type="number"
              min={1}
              max={10}
              value={draft.max ?? 5}
              onChange={(e) =>
                setDraft({ ...draft, max: Math.max(1, Math.min(10, Number(e.target.value) || 5)) })
              }
            />
          </label>
        ) : null}
        {draft.type === "relation" ? <RelationFields draft={draft} onChange={setDraft} /> : null}
        {draft.type === "rollup" ? <RollupFields draft={draft} onChange={setDraft} /> : null}
        {draft.type === "formula" ? (
          <FormulaEditor draft={draft} onChange={setDraft} error={error} rows={page?.rows ?? []} />
        ) : null}
        <div className="satrain-db-dialog__actions">
          <button type="button" className="satrain-btn" onClick={done}>
            {t("database.cancel")}
          </button>
          <button
            type="submit"
            className="satrain-btn"
            data-variant="primary"
            disabled={!!error || incomplete || name === ""}
          >
            {t("database.field.save")}
          </button>
        </div>
      </form>
    </Panel>
  );
}
