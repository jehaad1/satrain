import { useEffect, useRef } from "react";
import { useDatabaseUI } from "./context.tsx";
import type { ViewProps } from "./view-props.ts";

/**
 * A search was answered: `look` brings a row that was found into sight when the view shows none of them (another month,
 * a column past the edge). Once for each text, so the reader is free to look elsewhere after.
 */
export function useFound({ rows, loading }: ViewProps, look: () => void): void {
  const search = useDatabaseUI().overlay.search?.trim() ?? "";
  const looked = useRef("");
  const latest = useRef(look);
  latest.current = look;
  useEffect(() => {
    if (search === "") looked.current = "";
    else if (!loading && rows.length > 0 && looked.current !== search) {
      looked.current = search;
      latest.current();
    }
  }, [search, loading, rows]);
}
