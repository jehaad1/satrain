import { Icon } from "@satrain/react";
import { useRef } from "react";
import { useDatabaseUI } from "../context.tsx";

/** Search is an icon until it is pressed or holds words; `Esc` empties it, then closes it. */
export function Search(): React.JSX.Element {
  const { t, overlay, setOverlay } = useDatabaseUI();
  const field = useRef<HTMLInputElement>(null);
  const words = overlay.search ?? "";
  const search = (next: string): void => setOverlay({ ...overlay, search: next });
  return (
    <label
      className="satrain-db-search"
      data-tip={words ? undefined : t("database.search")}
      data-open={words ? "" : undefined}
    >
      <Icon name="search" />
      <input
        ref={field}
        type="search"
        className="satrain-db-search__input"
        dir="auto"
        enterKeyHint="search"
        aria-label={t("database.search")}
        placeholder={t("database.searchPlaceholder")}
        value={words}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          e.stopPropagation();
          if (words) search("");
          else e.currentTarget.blur();
        }}
      />
      {words ? (
        <button
          type="button"
          className="satrain-db-search__clear"
          aria-label={t("database.searchClear")}
          onClick={(e) => {
            e.preventDefault();
            search("");
            field.current?.focus();
          }}
        >
          <Icon name="x" />
        </button>
      ) : null}
    </label>
  );
}
