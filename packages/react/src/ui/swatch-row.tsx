import type { CSSProperties } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import type { MenuSwatches } from "./menu.tsx";

type Look = NonNullable<MenuSwatches["look"]>;
type Swatch = MenuSwatches["swatches"][number];

function paint(s: Swatch): CSSProperties | undefined {
  if (s.css === "") return undefined;
  return s.ink ? { background: s.css, color: s.ink } : { background: s.css };
}

/** The colors of a menu in a row: a disc of ink for the words, a patch with a letter on it for what is behind them. */
export function SwatchRow({
  row,
  active,
  onPoint,
  onSelect,
}: {
  readonly row: MenuSwatches;
  readonly active: string | undefined;
  readonly onPoint: (id: string) => void;
  readonly onSelect: (id: string) => void;
}): React.JSX.Element {
  const { dir } = useEditorContext();
  const look: Look = row.look ?? "fill";
  return (
    <fieldset className="satrain-menu-swatches">
      <legend className="satrain-menu-heading">{row.label}</legend>
      <div className="satrain-menu-swatch-row">
        {row.swatches.map((s) => (
          <button
            key={s.id}
            id={`satrain-menu-${s.id}`}
            type="button"
            tabIndex={-1}
            role="menuitemradio"
            aria-checked={s.checked ?? false}
            aria-label={s.label}
            data-tip={s.label}
            className="satrain-swatch"
            data-look={look}
            data-none={s.css === "" ? "" : undefined}
            data-highlighted={s.id === active}
            data-warn={s.warn ? "" : undefined}
            onMouseMove={() => onPoint(s.id)}
            onClick={() => onSelect(s.id)}
          >
            <span className="satrain-swatch-ink" style={paint(s)}>
              {s.ink ? (dir === "rtl" ? "ع" : "A") : null}
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
