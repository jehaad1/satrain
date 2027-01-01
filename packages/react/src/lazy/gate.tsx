import type { ComponentType } from "react";
import { HeldKeys, type Wants } from "./held-keys.tsx";
import { lazyPart, useClient } from "./lazy-part.tsx";

export { useClient };

/** Which keys belong to a part, also while its code is on the way ({@link HeldKeys}). A hook: it may read the editor. */
type UseWants<P> = (props: P) => Wants;

/** A component whose code loads when it is first drawn; `fallback` stands there meanwhile, or the keys it waits for. */
export function gate<P extends object>(
  load: () => Promise<ComponentType<P>>,
  fallback: React.ReactNode | ComponentType<P> = null,
  useWants?: UseWants<P>,
): ComponentType<P> {
  const Lazy = lazyPart(load);
  const Space = typeof fallback === "function" ? fallback : (): React.ReactNode => fallback;
  return function Gate(props: P): React.JSX.Element {
    const wants = useWants?.(props);
    if (!useClient()) return <Space {...props} />;
    return <Lazy waiting={wants ? <HeldKeys wants={wants} /> : <Space {...props} />} {...props} />;
  };
}
