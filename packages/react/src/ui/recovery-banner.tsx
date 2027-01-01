import type { RecoveryInfo } from "@satrain/core";
import { useEffect, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";

/** "We recovered unsaved changes from …": Restore / Dismiss (`editor.recovery`). Never auto-applies. */
export function RecoveryBanner(): React.JSX.Element | null {
  const { editor, announce } = useEditorContext();
  const [info, setInfo] = useState<RecoveryInfo | null>(editor.recovery.pending);
  useEffect(() => {
    setInfo(editor.recovery.pending);
    return editor.on("recovery", setInfo);
  }, [editor]);
  if (!info) return null;
  const time = new Intl.DateTimeFormat(editor.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(info.at);
  return (
    <div role="status" className="satrain-banner" data-kind="recovery">
      <span className="satrain-banner__text">{editor.t.t("journal.recovered", { time })}</span>
      <button
        type="button"
        className="satrain-btn"
        data-variant="primary"
        onClick={() =>
          void editor.recovery.restore().then((ok) => {
            if (ok) {
              setInfo(null);
              announce(editor.t.t("journal.restore"));
            }
          })
        }
      >
        {editor.t.t("journal.restore")}
      </button>
      <button
        type="button"
        className="satrain-btn"
        onClick={() => void editor.recovery.discard().then(() => setInfo(null))}
      >
        {editor.t.t("journal.dismiss")}
      </button>
    </div>
  );
}
