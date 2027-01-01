import { useEffect, useRef } from "react";

/**
 * The system's own color picker behind a menu row. It fires `input` while the person drags and `change` once they
 * commit: one step to undo, one recent color.
 */
export function useColorInput(
  initial: string,
  onCommit: (hex: string) => void,
): { readonly pick: () => void; readonly input: React.JSX.Element } {
  const ref = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onChange = (): void => commit.current(el.value);
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, []);
  return {
    pick: () => ref.current?.click(),
    input: (
      <input
        ref={ref}
        type="color"
        className="satrain-sr-only"
        tabIndex={-1}
        aria-hidden="true"
        defaultValue={initial}
      />
    ),
  };
}
