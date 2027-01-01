import type { ContentProps } from "./content.tsx";
import { Content as ContentStatic } from "./content-full.tsx";
import { useDrawnContent } from "./use-drawn-content.ts";

/**
 * Static renderer with every built-in feature: no editor (≈ 0.07 ms / 0.8 KB per message). Use it for chat history,
 * comments, previews and published pages; mount an editor only on intent. In the browser it draws equations and colors
 * code; in a server component use the one from `@satrain/react/ssr` (which leaves both to `drawContent`).
 * `@satrain/react/lean` has a `Content` that renders only the features you give it.
 * @example
 * ```tsx
 * import { Content } from "@satrain/react";
 *
 * export const Article = () => <Content content={doc} />;
 * ```
 */
export function Content(props: ContentProps): React.JSX.Element {
  const elementRef = useDrawnContent(props.content);
  return <ContentStatic elementRef={elementRef} {...props} />;
}
