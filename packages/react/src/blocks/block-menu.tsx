import type { BlockId } from "@satrain/core";
import { nextLanding } from "@satrain/core/engine";
import { useEffect, useMemo } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { blockEdge } from "../geometry/block-edge.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { COLOR_TOKENS, offeredColors, TEXT_COLORS } from "../ui/color-tokens.ts";
import { Icon } from "../ui/icon.tsx";
import { Menu, type MenuEntry } from "../ui/menu.tsx";
import { shortcutHint } from "../ui/ui-shortcuts.ts";
import { runChoice, turnChoices } from "./block-actions.ts";
import { labelOf } from "./catalog.ts";
import { chosenBlocks } from "./chosen-blocks.ts";
import { columnEntries } from "./column-actions.tsx";

// module-state-ok: immutable
const LISTS = new Set(["bulletList", "orderedList", "taskList"]);
// module-state-ok: immutable
const CAPTIONED = new Set(["image", "video", "audio", "embed"]);

const swatchCss = (color: string, kind: "text" | "background"): string =>
  color === "default"
    ? ""
    : color.startsWith("#")
      ? color
      : `var(--satrain-${color}-${kind === "text" ? "fg" : "bg"})`;

/** Languages offered for "language of this part" (any BCP-47 tag can be set through `blocks.update`). */
const LANGUAGES: readonly string[] = ["en", "ar", "fr", "es", "de", "pt", "ru", "zh", "ja", "ko"];

/** A language's own name ("العربية", "Français") so it can be found by someone who reads it. */
function languageName(tag: string): string {
  try {
    return new Intl.DisplayNames([tag], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

const isLine = (entry: MenuEntry | undefined): boolean =>
  entry !== undefined && "kind" in entry && entry.kind === "separator";

/** No line at an edge and never two in a row, once rows were taken away. */
const tidy = (entries: readonly MenuEntry[]): MenuEntry[] =>
  entries.filter(
    (e, i) => !isLine(e) || (i > 0 && i < entries.length - 1 && !isLine(entries[i + 1])),
  );

/** The block menu: turn into, color, duplicate, move, sort, delete; direction, language, copies and the lock behind "More". */
export function BlockMenu(): React.JSX.Element | null {
  const { editor, dir, rootRef, blockMenu, closeBlockMenu, announce, ui, classNames } =
    useEditorContext();
  const own = ui?.blockMenu;
  const colors = ui?.colors;
  const t = editor.t;
  const ref = blockMenu ? editor.blocks.get(blockMenu.id as never) : null;
  // Someone else (a collaborator, an agent) may delete the block this menu is about: close it instead of leaving it
  // anchored to a detached element, and give focus back to the text (EC-SYN-06).
  const gone = useEditorState(
    editor,
    (e) => blockMenu !== null && e.blocks.get(blockMenu.id as never) === null,
    Object.is,
  );
  useEffect(() => {
    if (!gone) return;
    closeBlockMenu();
    queueMicrotask(() => {
      if (document.activeElement === document.body) editor.focus();
    });
  }, [gone, closeBlockMenu, editor]);
  const items = useMemo<readonly MenuEntry[]>(() => {
    if (!ref) return [];
    const out: MenuEntry[] = [];
    const chosen = chosenBlocks(editor, ref.id);
    const { state } = editor.tiptap;
    const several = (chosen?.ids.length ?? 0) > 1;
    const turn = chosen ? turnChoices(editor, chosen) : [];
    const now = turn.find((c) => c.current);
    if (turn.some((c) => c.can)) {
      out.push({
        id: "m-turn",
        label: t.t("blockMenu.turnInto"),
        icon: <Icon name={now?.item.icon ?? "paragraph"} />,
        children: turn
          .filter((c) => c.can || c.current)
          .map(({ item, current }) => ({
            id: `turn:${item.id}`,
            label: labelOf(editor, item),
            icon: <Icon name={item.icon} />,
            checked: current,
          })),
      });
    }
    // "Copy link to block" when the host links notes (the noteLink feature's `blockHref` and `copy`).
    const linkItem =
      !several && editor.features.has("noteLink")
        ? [
            {
              id: "copyLink",
              label: t.t("blockMenu.copyLink"),
              icon: <Icon name="link" />,
              hint: shortcutHint(editor, "Mod-Alt-Shift-l"),
            },
          ]
        : [];
    const captionItem =
      !several &&
      CAPTIONED.has(ref.type) &&
      editor.tiptap.state.doc.nodeAt(chosen?.from ?? 0)?.content.size === 0
        ? [{ id: "caption", label: t.t("media.caption"), icon: <Icon name="caption" /> }]
        : [];
    const commentItem =
      !several && editor.comments.canComment()
        ? [{ id: "comment", label: t.t("comment.add"), icon: <Icon name="comment" /> }]
        : [];
    if (ref.attrs["locked"] === true) {
      // A locked block (EC-MOD-04) refuses edits, moves and deletes: offer only what is still possible.
      return [
        ...linkItem,
        { id: "copyMarkdown", label: t.t("blockMenu.copyMarkdown"), icon: <Icon name="file" /> },
        { id: "copyHtml", label: t.t("blockMenu.copyHtml"), icon: <Icon name="code" /> },
        { kind: "separator", id: "s-lock" },
        { id: "unlock", label: t.t("blockMenu.unlock"), icon: <Icon name="unlock" /> },
      ];
    }
    if ("textColor" in ref.attrs) {
      const text = (ref.attrs["textColor"] as string | null) ?? "default";
      const bg = ((ref.attrs["backgroundColor"] as string | null) ?? "default").replace(/-bg$/, "");
      const row = (kind: "text" | "bg", now: string): MenuEntry => ({
        kind: "swatches",
        id: `g-${kind}`,
        label: t.t(kind === "text" ? "blockMenu.textColor" : "blockMenu.background"),
        look: kind === "text" ? "letter" : "fill",
        swatches: offeredColors(
          editor,
          colors,
          now,
          kind === "text" ? TEXT_COLORS : COLOR_TOKENS,
        ).map(({ value: c, label }) => ({
          id: `${kind}:${c}`,
          label,
          css: swatchCss(c, kind === "text" ? "text" : "background"),
          ...(kind === "text" || c === "default" || c.startsWith("#")
            ? {}
            : { ink: swatchCss(c, "text") }),
          checked: c === now,
        })),
      });
      out.push({
        id: "m-color",
        label: t.t("blockMenu.color"),
        icon: <Icon name="palette" />,
        children: [row("text", text), row("bg", bg)],
      });
    }
    if (!several && chosen) out.push(...columnEntries(editor, chosen.from));
    // What is done every day stays on the first level; the rest is one level down (docs/internals/behaviors.md §5).
    out.push(
      { kind: "separator", id: "s-turn" },
      ...captionItem,
      {
        id: "duplicate",
        label: t.t("blockMenu.duplicate"),
        icon: <Icon name="copy" />,
        // The chord the behaviors keymap binds (Mod-d), written for this platform (⌘D on a Mac).
        hint: shortcutHint(editor, "Mod-d"),
      },
      ...commentItem,
      ...linkItem,
      {
        id: "moveUp",
        label: t.t("blockMenu.moveUp"),
        icon: <Icon name="arrow-up" />,
        disabled: !chosen || nextLanding(state.doc, chosen, -1) === null,
      },
      {
        id: "moveDown",
        label: t.t("blockMenu.moveDown"),
        icon: <Icon name="arrow-down" />,
        disabled: !chosen || nextLanding(state.doc, chosen, 1) === null,
      },
    );
    if (!several && LISTS.has(ref.type)) {
      out.push(
        { id: "sortAsc", label: t.t("blockMenu.sortAsc"), icon: <Icon name="sort" /> },
        { id: "sortDesc", label: t.t("blockMenu.sortDesc"), icon: <Icon name="sort" /> },
      );
    }
    // What is wanted now and then is behind one row, below what the host adds.
    const more: MenuEntry[] = [];
    if ("dir" in ref.attrs) {
      const dir = (ref.attrs["dir"] as string | null) ?? "auto";
      more.push({
        id: "m-dir",
        label: t.t("blockMenu.direction"),
        icon: <Icon name={editor.dir === "rtl" ? "align-end" : "align-start"} />,
        children: [
          { id: "dir:auto", label: t.t("blockMenu.dirAuto"), checked: dir === "auto" },
          { id: "dir:ltr", label: t.t("blockMenu.dirLtr"), checked: dir === "ltr" },
          { id: "dir:rtl", label: t.t("blockMenu.dirRtl"), checked: dir === "rtl" },
        ],
      });
    }
    if ("lang" in ref.attrs) {
      const lang = (ref.attrs["lang"] as string | null) ?? "auto";
      more.push({
        id: "m-lang",
        label: t.t("blockMenu.language"),
        icon: <Icon name="globe" />,
        children: [
          { id: "lang:auto", label: t.t("blockMenu.langAuto"), checked: lang === "auto" },
          ...LANGUAGES.map((tag) => ({
            id: `lang:${tag}`,
            label: languageName(tag),
            checked: lang.toLowerCase() === tag,
          })),
        ],
      });
    }
    more.push(
      {
        id: "clearFormatting",
        label: t.t("blockMenu.clearFormatting"),
        icon: <Icon name="clear-format" />,
      },
      { kind: "separator", id: "s-copy" },
      { id: "copyMarkdown", label: t.t("blockMenu.copyMarkdown"), icon: <Icon name="file" /> },
      { id: "copyHtml", label: t.t("blockMenu.copyHtml"), icon: <Icon name="code" /> },
      { kind: "separator", id: "s-lock" },
      { id: "lock", label: t.t("blockMenu.lock"), icon: <Icon name="lock" /> },
    );
    const gone = own?.remove;
    const kept = (list: readonly MenuEntry[]): readonly MenuEntry[] =>
      gone
        ? tidy(
            list.filter(
              // `m-copy` was one row holding both ways to copy.
              (e) =>
                !gone.includes(e.id) &&
                !(e.id.startsWith("copy") && e.id !== "copyLink" && gone.includes("m-copy")),
            ),
          )
        : list;
    const rest = kept(more);
    out.push(
      ...(own?.add ?? [])
        .filter((a) => a.when?.(ref.id, editor) ?? true)
        .flatMap((a, i): MenuEntry[] => [
          ...(i === 0 ? [{ kind: "separator" as const, id: "s-own" }] : []),
          {
            id: `own:${a.id}`,
            label: a.label,
            icon: a.glyph ?? <Icon name={a.icon ?? "more"} />,
            ...(a.hint ? { hint: a.hint } : {}),
          },
        ]),
      { kind: "separator", id: "s-more" },
      ...(rest.length > 0
        ? [{ id: "m-more", label: t.t("editor.more"), icon: <Icon name="more" />, children: rest }]
        : []),
      {
        id: "delete",
        label: t.t("blockMenu.delete"),
        icon: <Icon name="trash" />,
        hint: "Del",
        danger: true,
      },
    );
    return kept(out);
  }, [editor, ref, t, own, colors]);

  // Converted or moved by somebody else, the block has another element: the menu goes on beside that one.
  const block = useEditorState(
    editor,
    () => {
      if (!blockMenu || blockMenu.anchor.isConnected) return blockMenu?.anchor ?? null;
      const now = rootRef.current?.querySelector(`[data-id="${CSS.escape(blockMenu.id)}"]`);
      return now ?? blockMenu.anchor;
    },
    Object.is,
  );
  const anchor = useMemo(() => (block ? blockEdge(block, dir === "rtl", 0) : null), [block, dir]);
  if (!blockMenu || !ref) return null;
  const id = blockMenu.id;
  const select = (choice: string): void => {
    closeBlockMenu();
    // First back to the text: only an editor that has the focus keeps what changes in sight.
    editor.focus();
    if (choice.startsWith("own:"))
      own?.add?.find((a) => `own:${a.id}` === choice)?.run(id as BlockId, editor);
    else runChoice(editor, id, choice, announce);
  };
  return (
    <Menu
      open
      anchor={anchor}
      items={items}
      onSelect={select}
      label={t.t("blockMenu.label")}
      {...(classNames?.blockMenu ? { className: classNames.blockMenu } : {})}
      placement="bottom-start"
      offset={10}
      onDismiss={(reason) => {
        closeBlockMenu();
        if (reason !== "outside") editor.focus();
      }}
    />
  );
}
