import { type LazyChunk, lazyChunk } from "../internal/lazy-marks.ts";

/** Filling the cells of a table with a pasted table: only where there are tables, for it brings the table library. */
export const cellPaste: LazyChunk<typeof import("./cells.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./cells.ts"),
);
