import { useState } from "react";
import { useDatabaseUI } from "./context.tsx";
import { Star } from "./star.tsx";

/** Stars to press: the n-th gives n, the current one again clears the rating. */
export function RatingInput({
  value,
  max,
  label,
  onChange,
  inCell = false,
}: {
  readonly value: number;
  readonly max: number;
  readonly label: string;
  readonly onChange: (next: number | null) => void;
  /** In a cell of the table, which is the tab stop itself. */
  readonly inCell?: boolean;
}): React.JSX.Element {
  const { t } = useDatabaseUI();
  /** The star under the pointer: what a press would give is seen before it. */
  const [over, setOver] = useState(0);
  const shown = over || value;
  return (
    <span
      className="satrain-db-stars"
      role="group"
      aria-label={label}
      onPointerLeave={() => setOver(0)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          className="satrain-db-stars__one"
          tabIndex={inCell ? -1 : undefined}
          aria-pressed={n === value}
          aria-label={t("database.cell.rating", { value: n, max })}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setOver(n);
          }}
          onClick={(e) => {
            e.stopPropagation();
            setOver(0);
            onChange(n === value ? null : n);
          }}
        >
          <Star on={n <= shown} />
        </button>
      ))}
    </span>
  );
}
