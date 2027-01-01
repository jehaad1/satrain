import { useEffect, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { lazyPart } from "../lazy/lazy-part.tsx";

const Recovery = lazyPart(() => import("./recovery-banner.tsx").then((m) => m.RecoveryBanner));

/** The offer to restore what was not saved. Its code is fetched when there is something to restore. */
export function RecoveryBannerGate(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (editor.recovery.pending) setWanted(true);
    return editor.on("recovery", (info) => {
      if (info) setWanted(true);
    });
  }, [editor]);
  return wanted ? <Recovery /> : null;
}

/** Shown when the engine fell back to read-only safe mode: the content is preserved and can be copied out. */
export function SafeModeBanner(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  if (!editor.safeMode) return null;
  return (
    <div role="alert" className="satrain-banner" data-kind="safe-mode">
      <p className="satrain-banner__text">
        <strong>{editor.t.t("safe.title")}</strong> <span>{editor.t.t("safe.body")}</span>
      </p>
      <button
        type="button"
        className="satrain-btn"
        data-variant="outline"
        onClick={() => {
          const raw = JSON.stringify(editor.diagnostics.rawContent() ?? editor.getJSON(), null, 2);
          void navigator.clipboard?.writeText(raw);
        }}
      >
        {editor.t.t("safe.copy")}
      </button>
    </div>
  );
}
