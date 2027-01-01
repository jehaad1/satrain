/** A chunk loaded once and shared by every editor: `peek` is the module once it is here. */
export interface LazyChunk<M> {
  readonly peek: () => M | null;
  readonly load: () => Promise<M>;
}

/**
 * Wrap a dynamic `import()` so it runs once (a failed fetch is tried again next time) and its module can be read
 * synchronously after.
 *
 * @example
 * const scan = lazyChunk(() => import("./scan.ts"));
 * await scan.load(); scan.peek(); // the module
 * @since 0.1.0
 */
export function lazyChunk<M>(importer: () => Promise<M>): LazyChunk<M> {
  let loaded: M | null = null;
  let loading: Promise<M> | null = null;
  return {
    peek: () => loaded,
    load: () => {
      loading ??= importer().then(
        (m) => {
          loaded = m;
          return m;
        },
        (error: unknown) => {
          loading = null;
          throw error;
        },
      );
      return loading;
    },
  };
}
