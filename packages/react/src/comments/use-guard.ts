import { useCallback, useState } from "react";

/** Run what may fail (a store over the network) and say whether it did, for the message under it. */
export function useGuard(): readonly [
  failed: boolean,
  run: (work: () => Promise<unknown>) => Promise<boolean>,
] {
  const [failed, setFailed] = useState(false);
  const run = useCallback(async (work: () => Promise<unknown>): Promise<boolean> => {
    setFailed(false);
    try {
      await work();
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }, []);
  return [failed, run];
}
