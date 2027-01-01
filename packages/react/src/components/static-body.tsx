import { type ContentProps, PAGE } from "./content.tsx";
import { ContentClient } from "./content-client.tsx";

/**
 * A document standing where its editor will be: the live editor's own wrappers around static content, so opening the
 * editor does not move a pixel.
 */
export function StaticBody({
  width,
  ...content
}: ContentProps & { readonly width?: "full" }): React.JSX.Element {
  return (
    <div
      className="satrain-editor"
      data-preset={content.preset}
      data-frame="none"
      {...(width ? { "data-width": width } : {})}
    >
      <div className="satrain-editor-body">
        <ContentClient
          {...(PAGE.has(content.preset ?? "blocks") ? { scale: "page" as const } : {})}
          {...content}
        />
      </div>
    </div>
  );
}
