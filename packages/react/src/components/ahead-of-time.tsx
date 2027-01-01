import { type ComponentType, Suspense } from "react";

/**
 * A live editor cannot be made ahead of time: its ids are random and its transactions carry the time, and a framework
 * that renders pages at build time (Next.js with Cache Components) stops at either. It keeps the fallback of the nearest
 * boundary instead and makes the rest for each visit. This is that boundary, so `<Editor />` needs none from the page.
 * Every other renderer goes straight to the editor.
 */
export function aheadOfTime<P extends object>(
  Live: ComponentType<P>,
  Before: ComponentType<P>,
): (props: P) => React.JSX.Element {
  return function AheadOfTime(props: P): React.JSX.Element {
    return (
      <Suspense fallback={<Before {...props} />}>
        <Live {...props} />
      </Suspense>
    );
  };
}
