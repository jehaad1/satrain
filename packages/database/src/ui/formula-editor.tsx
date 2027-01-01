import { useLayoutEffect, useRef, useState } from "react";
import {
  type FormulaProblem,
  type FormulaSyntaxError,
  formulaFunctionList,
} from "../formula/index.ts";
import { tryFormula } from "../formula/try.ts";
import type { Field, Row } from "../model.ts";
import { cellOf, cellText, foldText } from "../values.ts";
import { CellView } from "./cell-view.tsx";
import { ChoiceField } from "./choice.tsx";
import { useDatabaseUI } from "./context.tsx";
import { FieldIcon } from "./field-icon.tsx";

type FormulaField = Extract<Field, { type: "formula" }>;

/**
 * Formula text with what it gives for a row (or what is wrong with it), the fields and functions to insert at the
 * cursor, and the kind of result, which follows the formula until somebody picks one.
 */
export function FormulaEditor({
  draft,
  onChange,
  error,
  rows,
}: {
  draft: FormulaField;
  onChange: (f: Field) => void;
  error: FormulaSyntaxError | null;
  /** Rows to try it on. */
  rows: readonly Row[];
}): React.JSX.Element {
  const { t, fields, ctx } = useDatabaseUI();
  const attempt = (field: FormulaField): ReturnType<typeof tryFormula> =>
    tryFormula(field, rows, fields, {
      locale: ctx.locale,
      now: ctx.now,
      ...(ctx.computed ? { base: ctx.computed } : {}),
    });
  const sample = error ? null : attempt(draft);
  /** Somebody chose another kind of result than the formula gives: it stays. */
  const [chosen, setChosen] = useState(sample !== null && sample.resultType !== draft.resultType);
  const write = (expression: string): void => {
    const next = { ...draft, expression };
    const found = chosen ? null : attempt(next);
    onChange(found ? { ...next, resultType: found.resultType } : next);
  };
  const title = fields.find((f) => f.type === "text");
  const help = (name: string): string =>
    t(`database.formula.fn.${name}` as "database.formula.fn.if"); // as-ok: every function has its words
  const wrong = (e: FormulaSyntaxError): string => {
    const what = e.what === undefined ? "" : `\u2068${e.what}\u2069`; // code stays in one piece in any language
    return t(`database.formula.wrong.${e.code as Exclude<FormulaProblem, "empty">}`, { what }); // as-ok: not shown when empty
  };
  const area = useRef<HTMLTextAreaElement>(null);
  const pendingCaret = useRef<number | null>(null);
  // React has committed the controlled textarea value before layout effects run.
  // Return focus now so the next space types text instead of activating the field button again.
  useLayoutEffect(() => {
    const el = area.current;
    const caret = pendingCaret.current;
    if (!el || caret === null) return;
    pendingCaret.current = null;
    el.focus();
    el.setSelectionRange(caret, caret);
  });
  const [query, setQuery] = useState("");
  const q = foldText(query.trim(), ctx.locale);
  const list = formulaFunctionList().filter(
    (f) =>
      q === "" || [f.name, f.doc, help(f.name)].some((s) => foldText(s, ctx.locale).includes(q)),
  );
  const insert = (text: string): void => {
    const el = area.current;
    const at = el
      ? [el.selectionStart, el.selectionEnd]
      : [draft.expression.length, draft.expression.length];
    const next = `${draft.expression.slice(0, at[0])}${text}${draft.expression.slice(at[1])}`;
    const pos = (at[0] ?? 0) + text.length;
    pendingCaret.current = text.endsWith("()") ? pos - 1 : pos;
    write(next);
  };
  return (
    <>
      <label className="satrain-db-field">
        <span>{t("database.field.expression")}</span>
        <textarea
          ref={area}
          className="satrain-db-input satrain-db-formula"
          dir="ltr"
          spellCheck={false}
          rows={3}
          value={draft.expression}
          aria-invalid={error !== null && error.code !== "empty"}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      {error ? (
        <p className="satrain-db-muted satrain-db-try" role="alert">
          {error.code === "empty" ? "" : wrong(error)}
        </p>
      ) : (
        <p className="satrain-db-muted satrain-db-try">
          {sample ? (
            <>
              <bdi>{title ? cellText(title, cellOf(sample.row, title, ctx), ctx) : null}</bdi>
              <bdi className="satrain-db-try__value">
                <CellView
                  field={{ ...draft, resultType: sample.resultType }}
                  value={sample.value}
                  ctx={ctx}
                  t={t}
                />
              </bdi>
            </>
          ) : (
            t("database.field.valid")
          )}
        </p>
      )}
      <ChoiceField
        label={t("database.field.resultType")}
        value={draft.resultType}
        options={(["number", "text", "boolean", "date"] as const).map((r) => ({
          id: r,
          label: t(`database.field.result.${r}` as "database.field.result.text"),
        }))}
        onChange={(resultType) => {
          setChosen(true);
          onChange({ ...draft, resultType });
        }}
      />
      <fieldset className="satrain-db-field">
        <legend>{t("database.formula.fields")}</legend>
        <div className="satrain-db-chips-edit">
          {fields
            .filter((f) => f.id !== draft.id)
            .map((f) => (
              <button
                key={f.id}
                type="button"
                className="satrain-btn"
                onClick={() => insert(`prop(${JSON.stringify(f.name)})`)}
              >
                <FieldIcon type={f.type} />
                <bdi>{f.name}</bdi>
              </button>
            ))}
        </div>
      </fieldset>
      <div className="satrain-db-field">
        <input
          className="satrain-db-input"
          type="search"
          aria-label={t("database.formula.search")}
          placeholder={t("database.formula.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul
          className="satrain-db-fieldlist satrain-db-functions"
          aria-label={t("database.field.functions")}
        >
          {list.length === 0 ? (
            <li className="satrain-db-muted">{t("database.formula.noMatch")}</li>
          ) : null}
          {list.map((f) => (
            <li key={f.name}>
              <button type="button" className="satrain-db-fn" onClick={() => insert(`${f.name}()`)}>
                <code dir="ltr">{f.sig}</code>
                <span className="satrain-db-muted">{help(f.name)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
