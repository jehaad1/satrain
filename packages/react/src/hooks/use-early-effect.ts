import { useEffect, useLayoutEffect } from "react";

/**
 * An effect in the same turn as the render. What opens with a shortcut takes the focus in it: one turn later the next
 * key is already in the text, where it replaces the selected words. (A server renders no effects; React 18 warns
 * about `useLayoutEffect` there.)
 */
export const useEarlyEffect: typeof useEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;
