import type { SatrainEditor } from "@satrain/core";
import { useSyncExternalStore } from "react";
import { useEditor } from "../context/editor-context.tsx";
import { useFileDropLine } from "../geometry/file-drop-line.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { IconButton } from "./primitives.tsx";

/** Does a block of the text stand for this upload? */
function inText(editor: SatrainEditor, id: string): boolean {
  let found = false;
  editor.tiptap.state.doc.descendants((node) => {
    found ||= node.attrs["uploadId"] === id;
    return !found && !node.isTextblock;
  });
  return found;
}

/**
 * Progress for uploads that have no block in the text (U-25), such as a file of a table's cell: one row each, with a
 * cancel / retry action. A block shows its own progress, and has the button to cancel or try again (EC-MED-09), so the
 * page under the editor stays where it is. Renders nothing when idle. Also home of the line where files held over the
 * text would go.
 * @example
 * ```tsx
 * import { UploadTray } from "@satrain/react";
 *
 * export const Uploads = () => <UploadTray />;
 * ```
 */
export function UploadTray(): React.JSX.Element | null {
  const editor = useEditor();
  const t = withAllMessages(editor.t);
  const records = useSyncExternalStore(
    (cb) => editor.uploads.subscribe(cb),
    () => editor.uploads.list(),
    () => editor.uploads.list(),
  );
  useFileDropLine();
  const live = records.filter(({ status }) => status !== "done" && status !== "aborted");
  // The text changes on its own: a block takes over right after its file was accepted.
  const placed = useEditorState(editor, (e) =>
    live
      .filter((r) => inText(e, r.id))
      .map((r) => r.id)
      .join(),
  ).split(",");
  const active = live.filter((r) => !placed.includes(r.id));
  if (active.length === 0) return null;
  return (
    <div className="satrain-upload-tray" role="status" aria-live="polite">
      {active.map((r) => (
        <div key={r.id} className="satrain-upload-row" data-status={r.status}>
          <span className="satrain-upload-name">{r.meta.name}</span>
          {r.waiting ? (
            <span className="satrain-upload-waiting">{t.t("upload.waiting")}</span>
          ) : (
            <progress
              max={r.total || 1}
              value={r.loaded}
              aria-label={`${t.t("upload.uploading")} ${r.meta.name}`}
            />
          )}
          {r.status === "failed" ? (
            <IconButton
              icon="refresh"
              label={t.t("upload.retry")}
              onClick={() => editor.uploads.retry(r.id)}
            />
          ) : null}
          <IconButton
            icon="x"
            label={t.t("upload.cancel")}
            onClick={() => editor.uploads.cancel(r.id)}
          />
        </div>
      ))}
    </div>
  );
}
