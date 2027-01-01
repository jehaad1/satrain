/**
 * The first words and the rest as one table. A call marked pure, not a spread in place: a bundler keeps a spread it has
 * no use for, and with it the whole file in the first download.
 */
export function join<A extends object, B extends object>(first: A, more: B): A & B {
  return { ...first, ...more };
}
