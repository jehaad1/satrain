import type { DatabaseHost } from "@satrain/core";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useEditor } from "../context/editor-context.tsx";
import { keepName } from "./keep-name.ts";
import { type BuiltinDatabases, loadDatabases } from "./load.ts";

/** Picked from a menu, without its rows yet. */
const isPicked = (host: DatabaseHost): boolean =>
  host.attrs().databaseId?.startsWith("new.") === true && !host.attrs().data;

/**
 * Databases of an editor that was given no `<DatabaseBlocks>`: kept in the document. The code is fetched when the
 * document has one or somebody picks one, never before. What is picked stands in the page at once as a block without
 * rows (`new.board.…`), which `<DatabaseBlocks>` fills as soon as it is here.
 */
export function Databases(): React.JSX.Element | null {
  const editor = useEditor();
  const { databases, t } = editor;
  const [Blocks, setBlocks] = useState<BuiltinDatabases | null>(null);
  /** Why the code is not here: it can be asked for again, or only a new page can have it. */
  const [failed, setFailed] = useState<"offline" | "broken" | null>(null);
  const subscribe = useCallback((cb: () => void) => databases.subscribe(cb), [databases]);
  const taken = useSyncExternalStore(
    subscribe,
    () => databases.taken,
    () => true,
  );
  const hosts = useSyncExternalStore(subscribe, databases.list, databases.list);
  // Another reference is a database of the host, whose own views may be on their way.
  const isOurs = (h: DatabaseHost): boolean => h.attrs().data !== null || isPicked(h);
  const wanted = !taken && !Blocks && hosts.some(isOurs);

  useEffect(() => {
    if (taken || Blocks) return;
    const standIn = {
      create: async ({ view = "table", template = "blank" }) => ({
        databaseId: `new.${view}.${template}.${Date.now().toString(36)}`,
      }),
    };
    databases.provider = standIn;
    databases.touch(); // a menu that is open shows them
    return () => {
      if (databases.provider === standIn) databases.provider = null;
    };
  }, [databases, taken, Blocks]);

  useEffect(() => {
    if (!wanted || failed) return;
    let here: BuiltinDatabases | null = null;
    let on = true;
    const done = keepName(editor, () => databases.list().find((h) => h.selected && isPicked(h)));
    loadDatabases().then(
      (loaded) => {
        if (!on) return;
        here = loaded;
        if (loaded) setBlocks(() => loaded);
        else setFailed("offline");
      },
      (error: unknown) => {
        if (!on) return;
        editor.diagnostics.report(error);
        setFailed("broken");
      },
    );
    return () => {
      on = false;
      done(here !== null);
    };
  }, [wanted, failed, editor, databases]);
  useEffect(() => {
    if (failed !== "offline") return;
    const again = (): void => setFailed(null);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [failed]);

  if (Blocks) return taken ? null : <Blocks fallback />;
  if (!failed || !wanted) return null;
  return (
    <>
      {hosts.filter(isOurs).map((h) =>
        createPortal(
          <div role="alert" className="satrain-block-error">
            <span>{t.t(failed === "broken" ? "block.reload" : "block.failed")}</span>
            {failed === "broken" ? null : (
              <button
                type="button"
                className="satrain-btn"
                data-variant="outline"
                onClick={() => setFailed(null)}
              >
                {t.t("error.retry")}
              </button>
            )}
          </div>,
          h.element,
          h.id,
        ),
      )}
    </>
  );
}
