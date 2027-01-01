/**
 * Do something with code that is fetched for it. When the code cannot be fetched (offline) `otherwise` runs, or nothing
 * happens: the act is not done, and the next one asks again. An error in `use` is an error like any other.
 */
export function later<M>(chunk: Promise<M>, use: (code: M) => void, otherwise?: () => void): void {
  void chunk.then(use, otherwise ?? (() => undefined));
}
