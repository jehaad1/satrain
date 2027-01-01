import { type LazyChunk, lazyChunk } from "../../internal/lazy-chunk.ts";

/**
 * What draws and edits equations: fetched by the first equation (tests load it up front).
 *
 * @example
 * await texChunk.load();
 * @since 0.1.0
 */
export const texChunk: LazyChunk<typeof import("./late.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./late.ts"),
);
