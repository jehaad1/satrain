import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";

/** Props of {@link Watermark}. */
export interface WatermarkProps {
  /** The label that tiles across the surface ("Confidential: jane@example.com"). */
  readonly text: string;
  /** `"readonly"` (default) shows it only while the editor is not editable; `"always"` also while editing. */
  readonly when?: "readonly" | "always";
}

/** Tiles of the pattern: enough to cover a wide, tall document box (the layer clips what does not fit). */
const TILES = Array.from({ length: 60 }, (_, i) => i);

/**
 * A repeating, diagonal label over the document (compliance "slot"): the host decides the text: typically
 * the viewer's identity and the classification. It never takes pointer events, never enters the document (exports are
 * unaffected) and is hidden from assistive technology. It is a deterrent and a label, not DLP: anyone with the page
 * can remove the element; enforce confidentiality with `policy` (copy / export / print decisions) on the server side.
 *
 * @example
 * <Editor mode="readonly" watermark="Confidential: jane@example.com" />
 * @since 0.1.0
 */
export function Watermark({ text, when = "readonly" }: WatermarkProps): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const editable = useEditorState(editor, (e) => e.isEditable, Object.is);
  if (text.trim() === "" || (when === "readonly" && editable)) return null;
  return (
    <div className="satrain-watermark" aria-hidden="true" data-testid="satrain-watermark">
      <div className="satrain-watermark__grid">
        {TILES.map((i) => (
          <span key={i} className="satrain-watermark__tile">
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}
