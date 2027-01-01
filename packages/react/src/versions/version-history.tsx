import {
  type BlockDiff,
  type DocVersion,
  type DocVersionMeta,
  diffDocs,
  restoreVersion,
  type SatrainEditor,
  saveVersion,
  type VersionStore,
} from "@satrain/core";
import { useContext, useEffect, useRef, useState } from "react";
import type { UserLookup } from "../comments/thread-card.tsx";
import { EditorContext } from "../context/editor-context.tsx";
import { usePanelPlace } from "../geometry/beside.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { when, whenInList } from "../i18n/when.ts";
import { Button } from "../ui/primitives.tsx";
import { DiffRow } from "./diff-view.tsx";
import { HistoryButton } from "./history-button.tsx";

/** Props of {@link VersionHistory}. */
export interface VersionHistoryProps {
  /** Where versions live (Convex/REST adapter or `createMemoryVersionStore()`). */
  readonly store: VersionStore;
  /** Defaults to the surrounding `<Editor>` / `<EditorProvider>`. */
  readonly editor?: SatrainEditor;
  /** Id recorded as the author of versions saved/restored from this panel. */
  readonly authorId?: string;
  readonly users?: UserLookup;
  readonly className?: string;
  readonly label?: string;
  /** Called after a restore (the host may want to flush its save queue). */
  readonly onRestored?: (version: DocVersion) => void;
}

/**
 * Version history: save a named version, browse snapshots, see **what changed since** each one (block diff with word
 * level text), restore one. A restore is a single undoable transaction and snapshots the current content first, so
 * it is never destructive (`restoreVersion`). As a child of `<Editor>` it stands beside the words, or behind a button
 * where there is no room for both.
 * @example
 * ```tsx
 * import { createMemoryVersionStore } from "@satrain/core";
 * import { VersionHistory } from "@satrain/react";
 *
 * const store = createMemoryVersionStore();
 * export const History = () => <VersionHistory editor={editor} store={store} />;
 * ```
 */
export function VersionHistory({
  store,
  editor: given,
  authorId,
  users,
  className,
  label,
  onRestored,
}: VersionHistoryProps): React.JSX.Element {
  const ctx = useContext(EditorContext);
  const editor = given ?? ctx?.editor;
  if (!editor) throw new Error("VersionHistory needs an `editor` prop or an <EditorProvider>.");
  const t = withAllMessages(editor.t);
  const box = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const away = usePanelPlace(box) === "away";
  const [versions, setVersions] = useState<readonly DocVersionMeta[] | null>(null);
  const [selected, setSelected] = useState<DocVersion | null>(null);
  /** Diff of the selected version against the document (again after a pause in the writing, never per keystroke). */
  const [changes, setChanges] = useState<readonly BlockDiff[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const refresh = async (): Promise<void> => {
    try {
      setVersions(await store.list());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload when the store changes
  useEffect(() => {
    void refresh();
  }, [store]);

  // What is compared is what is written now, once the writing rests.
  useEffect(() => {
    if (!selected) return;
    return editor.on("change", () =>
      setChanges(diffDocs(selected.json, editor.getJSON({ compact: false }))),
    );
  }, [editor, selected]);
  const authorName = (id: string | null): string | null =>
    id === null ? null : (users?.(id)?.name ?? id);

  const labels = {
    added: t.t("version.added"),
    removed: t.t("version.removed"),
    changed: t.t("version.changed"),
    moved: t.t("version.moved"),
  } as const;

  const guarded = async (fn: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const parts = (
    <>
      <form
        className="satrain-versions__save"
        onSubmit={(e) => {
          e.preventDefault();
          void guarded(async () => {
            const trimmed = name.trim();
            await saveVersion(editor, store, {
              ...(trimmed ? { label: trimmed } : {}),
              ...(authorId ? { authorId } : {}),
            });
            setName("");
            await refresh();
          });
        }}
      >
        <input
          className="satrain-input"
          value={name}
          aria-label={t.t("version.name")}
          placeholder={t.t("version.name")}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" aria-disabled={busy}>
          {t.t("version.save")}
        </Button>
      </form>
      {error ? (
        <p className="satrain-versions__error" role="alert">
          {error}
        </p>
      ) : null}
      {versions === null ? (
        <p className="satrain-versions__empty">{t.t("version.loading")}</p>
      ) : versions.length === 0 ? (
        <p className="satrain-versions__empty">{t.t("version.empty")}</p>
      ) : (
        <ul ref={list} className="satrain-versions__list" aria-label={t.t("version.title")}>
          {versions.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                className="satrain-versions__item"
                title={when(editor, v.createdAt, true)}
                aria-pressed={selected?.id === v.id}
                onClick={() =>
                  void guarded(async () => {
                    if (selected?.id === v.id) return setSelected(null); // the same press again closes it
                    const version = await store.get(v.id);
                    setSelected(version);
                    setChanges(
                      version ? diffDocs(version.json, editor.getJSON({ compact: false })) : null,
                    );
                  })
                }
              >
                {/* Without a name a version is known by its time. */}
                <span className="satrain-versions__label">
                  {v.label ?? whenInList(editor, v.createdAt)}
                </span>
                <span className="satrain-versions__meta">
                  {v.label ? <span>{whenInList(editor, v.createdAt)}</span> : null}{" "}
                  <span>{authorName(v.authorId) ?? (v.label ? null : t.t("version.auto"))}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && changes ? (
        <div className="satrain-versions__detail">
          <h3 className="satrain-versions__subtitle">{t.t("version.compare")}</h3>
          {changes.length === 0 ? (
            <p className="satrain-versions__empty">{t.t("version.noChanges")}</p>
          ) : (
            <ul className="satrain-diff" aria-label={t.t("version.compare")}>
              {changes.map((c, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a diff is a fixed snapshot, never reordered
                <DiffRow key={`${c.kind}:${c.id ?? i}:${i}`} change={c} labels={labels} />
              ))}
            </ul>
          )}
          <Button
            className="satrain-versions__restore"
            aria-disabled={busy || !editor.isEditable || changes.length === 0}
            onClick={() => {
              if (!editor.isEditable || changes.length === 0) return;
              void guarded(async () => {
                const restored = await restoreVersion(editor, store, selected.id, {
                  ...(authorId ? { authorId } : {}),
                  label: t.t("version.beforeRestore"),
                });
                if (!restored.ok) throw restored.error;
                setMessage(t.t("version.restored"));
                const within = list.current?.parentElement ?? null;
                const had = within?.contains(within.ownerDocument.activeElement) ?? false;
                setSelected(null);
                setChanges(null);
                await refresh();
                // The button that was pressed is gone: the keys go to what was written down before, the way back.
                if (had) list.current?.querySelector("button")?.focus({ preventScroll: true });
                onRestored?.(restored.value);
              });
            }}
          >
            {t.t("version.restore")}
          </Button>
        </div>
      ) : null}
      <p className="satrain-sr-only" role="status" aria-live="polite">
        {message}
      </p>
    </>
  );
  const title = label ?? t.t("version.title");
  return (
    <section
      ref={box}
      // Inside an <EditorProvider> the panel inherits its theme and direction; standalone it is its own root.
      className={[ctx ? undefined : "satrain-root", "satrain-versions", className]
        .filter(Boolean)
        .join(" ")}
      aria-label={title}
      {...(away ? { "data-away": "" } : {})}
    >
      {away ? (
        <HistoryButton label={title}>{parts}</HistoryButton>
      ) : (
        <div className="satrain-panel">
          <h2 className="satrain-versions__title">{t.t("version.title")}</h2>
          {parts}
        </div>
      )}
    </section>
  );
}
