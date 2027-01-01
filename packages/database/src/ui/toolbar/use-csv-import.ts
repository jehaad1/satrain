import { decodeText } from "@satrain/core";
import { useRef, useState } from "react";
import { useDatabaseUI } from "../context.tsx";
import { importCsv, pickCsv } from "../import-export.ts";

/** Pick a CSV file and add its rows, with progress and a way to stop. */
export function useCsvImport(): {
  readonly progress: { readonly done: number; readonly total: number } | null;
  readonly start: (doc: Document) => Promise<void>;
  readonly cancel: () => void;
} {
  const ui = useDatabaseUI();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const start = async (doc: Document): Promise<void> => {
    const file = await pickCsv(doc);
    if (!file) return;
    abort.current = new AbortController();
    try {
      const result = await importCsv(
        ui,
        decodeText(new Uint8Array(await file.arrayBuffer())).text,
        (done, total) => setProgress({ done, total }),
        abort.current.signal,
      );
      if (result.unread > 0) ui.tell(ui.t("database.unread", { count: result.unread }));
      ui.announce(
        ui.t(result.truncated ? "database.importTruncated" : "database.imported", {
          count: result.imported,
        }),
      );
    } finally {
      setProgress(null);
    }
  };
  return { progress, start, cancel: () => abort.current?.abort() };
}
