import type { KeyBinding } from "@satrain/core";
import { useEffect, useMemo, useState } from "react";
import { fold } from "../blocks/catalog-search.ts";
import { useEditorContext } from "../context/editor-context.tsx";
import { Modal } from "../ui/modal.tsx";
import { IconButton } from "../ui/primitives.tsx";
import { formatShortcut } from "../ui/shortcut.ts";
import { useUiShortcut } from "../ui/ui-shortcuts.ts";
import { GROUPS, groupOf, placeOf, SHORTCUT_MESSAGES } from "./shortcut-words.ts";

/** Props of {@link ShortcutsDialog}. */
export interface ShortcutsDialogProps {
  /** Chord that opens it (default `Mod-Alt-h`). */
  readonly shortcut?: string;
  /** Open as soon as it mounts (the lazy gate saw the chord before this chunk had loaded). */
  readonly initialOpen?: boolean;
}

const isShown = (id: string): boolean => groupOf(id) !== null;

/** `⌘B`, both keys when there are two that differ, and the first and last of a row of them (heading levels). */
function keysOf(binding: KeyBinding, isMac: boolean): readonly string[] {
  const keys = [...new Set(binding.keys.map((k) => formatShortcut(k, isMac)))];
  return keys.length > 2 ? [`${keys[0]} … ${keys.at(-1)}`] : keys;
}

/**
 * Every shortcut worth knowing, generated from the keymap registry (so rebinding and disabled features show up
 * correctly), grouped by what a person wants to do, searchable, with platform-correct key names.
 */
export function ShortcutsDialog({
  shortcut = "Mod-Alt-h",
  initialOpen = false,
}: ShortcutsDialogProps): React.JSX.Element | null {
  const { editor, rootRef } = useEditorContext();
  const pressed = useUiShortcut(editor, "ui.shortcuts", shortcut, "Keyboard shortcuts");
  const [open, setOpen] = useState(initialOpen);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onKey = (e: KeyboardEvent): void => {
      if (!pressed(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setQuery("");
      setOpen(true);
    };
    root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  }, [rootRef, pressed]);

  const groups = useMemo(() => {
    if (!open) return [];
    const { t, keymap } = editor;
    t.extend(SHORTCUT_MESSAGES);
    const q = fold(query.trim());
    const rows = keymap
      .list()
      .filter((b) => b.keys.length > 0 && isShown(b.id))
      .sort((a, b) => placeOf(a.id) - placeOf(b.id))
      .map((b) => ({
        id: b.id,
        group: groupOf(b.id),
        name: t.has(`keys.${b.id}`) ? t.tx(`keys.${b.id}`) : b.description.replace(/\.$/, ""),
        keys: keysOf(b, keymap.isMac),
      }))
      .filter((row) => fold(`${row.name} ${row.keys.join(" ")}`).includes(q));
    return GROUPS.map((group) => ({
      group,
      name: t.tx(`keys.group.${group}`),
      rows: rows.filter((row) => row.group === group),
    })).filter(({ rows: some }) => some.length > 0);
  }, [open, query, editor, editor.t]);

  return (
    <Modal
      open={open}
      label={editor.t.t("shortcuts.title")}
      onClose={() => {
        setOpen(false);
        editor.focus();
      }}
      className="satrain-shortcuts"
    >
      <div className="satrain-shortcuts-head">
        <h2 className="satrain-shortcuts-title">{editor.t.t("shortcuts.title")}</h2>
        <IconButton
          icon="x"
          label={editor.t.t("shortcuts.close")}
          onClick={() => {
            setOpen(false);
            editor.focus();
          }}
        />
      </div>
      <input
        type="search"
        className="satrain-palette-input"
        ref={(el) => el?.focus()}
        placeholder={editor.t.t("shortcuts.search")}
        aria-label={editor.t.t("shortcuts.search")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <section
        className="satrain-shortcuts-body"
        aria-label={editor.t.t("shortcuts.title")}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard-reachable (axe: scrollable-region-focusable)
        tabIndex={0}
      >
        {groups.length === 0 ? (
          <div className="satrain-menu-empty">{editor.t.t("shortcuts.empty")}</div>
        ) : null}
        {groups.map(({ group, name, rows }) => (
          <section key={group} className="satrain-shortcuts-group" aria-label={name}>
            <h3 className="satrain-palette-group">{name}</h3>
            <dl>
              {rows.map((row) => (
                <div key={row.id} className="satrain-shortcuts-row">
                  <dt>{row.name}</dt>
                  <dd>
                    {row.keys.map((keys) => (
                      <kbd key={keys} className="satrain-kbd" dir="ltr">
                        {keys}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </section>
    </Modal>
  );
}
