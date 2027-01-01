import { type LazyChunk, lazyChunk } from "../internal/lazy-marks.ts";
import { cellPaste } from "./load-cells.ts";

/**
 * The paste pipeline (planning, the HTML cleaner for Word, Docs, Sheets and the web, slices): about 16 KB gz that an
 * editor nobody has pasted into yet does not need. Fetched once for every editor when the browser is idle after
 * mounting; a paste that comes first waits for it at its place (EC-PST-22).
 */
export const pastePipeline: LazyChunk<typeof import("./pipeline.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./pipeline.ts"),
);

/** The pipeline once everything a paste needs in an editor with these features is here, else `null`. */
export const readyPipeline = (
  features: ReadonlySet<string>,
): typeof import("./pipeline.ts") | null =>
  features.has("table") && !cellPaste.peek() ? null : pastePipeline.peek();

/** Fetch everything a paste needs in an editor with these features. */
export const loadPipeline = async (features: ReadonlySet<string>): Promise<void> => {
  await Promise.all([pastePipeline.load(), features.has("table") ? cellPaste.load() : null]);
};
