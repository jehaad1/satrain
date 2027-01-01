import { useState } from "react";
import { turnSelected } from "../blocks/block-actions.ts";
import { availableItems, labelOf } from "../blocks/catalog.ts";
import { useEditorContext } from "../context/editor-context.tsx";
import { useFonts } from "../fonts/fonts.tsx";
import { useActiveState, useEditorState } from "../hooks/use-editor-state.ts";
import { TURN_INTO, useBlockKind } from "./block-kind.ts";
import { useColorInput } from "./color-input.tsx";
import { useCustomSize } from "./custom-size.tsx";
import { Icon, type IconName } from "./icon.tsx";
import type { MenuEntry } from "./menu.tsx";
import { MenuButton } from "./menu-button.tsx";
import {
  applyColor,
  type ColorKind,
  colorEntries,
  cssOf,
  currentColor,
  familyEntries,
  sizeEntries,
  useRecentColors,
} from "./style-choices.ts";
import type { ToolbarCustomItem } from "./toolbar-items.ts";
import { shortcutHint } from "./ui-shortcuts.ts";

interface Props {
  readonly tabIndex?: number;
}

/** What the selected words are, and everything they can become. */
export function TurnIntoMenu({
  tabIndex,
  compact = false,
}: Props & {
  /** Only the icon (a narrow window). */ readonly compact?: boolean;
}): React.JSX.Element {
  const { editor } = useEditorContext();
  const kind = useBlockKind();
  /** What the selected blocks cannot become (a picture has no line for a toggle), looked up when the list opens. */
  const [cannot, setCannot] = useState<ReadonlySet<string>>(new Set());
  const items = availableItems(editor)
    .filter((i) => TURN_INTO.includes(i.id))
    .sort((a, b) => TURN_INTO.indexOf(a.id) - TURN_INTO.indexOf(b.id));
  const now = kind === null ? undefined : (items.find((i) => i.id === kind) ?? items[0]);
  const label = editor.t.t("editor.turnInto");
  return (
    <MenuButton
      label={label}
      {...(tabIndex === undefined ? {} : { tabIndex })}
      onOpen={() =>
        setCannot(
          new Set(items.filter((i) => turnSelected(editor, i.id) === null).map((i) => i.id)),
        )
      }
      items={items
        .filter((i) => i === now || !cannot.has(i.id))
        .map((item) => ({
          id: item.id,
          label: labelOf(editor, item),
          icon: <Icon name={item.icon} />,
          checked: item.id === now?.id,
        }))}
      onSelect={(id) => {
        if (id === now?.id) return true;
        const turned = turnSelected(editor, id);
        if (turned) editor.tiptap.view.dispatch(turned);
        else if (turned === undefined) items.find((i) => i.id === id)?.run(editor);
        return true;
      }}
    >
      {compact ? (
        <Icon name={now?.icon ?? "paragraph"} />
      ) : (
        <span className="satrain-toolbar-kind">{now ? labelOf(editor, now) : label}</span>
      )}
    </MenuButton>
  );
}

const ALIGN = ["start", "center", "end", "justify"] as const;
// module-state-ok: immutable lookup, never mutated
const ALIGN_ICON: Readonly<Record<(typeof ALIGN)[number], IconName>> = {
  start: "align-start",
  center: "align-center",
  end: "align-end",
  justify: "align-justify",
};

/** Alignment of the selected blocks; `start` and `end` are drawn for the direction of the text. */
export function AlignMenu({ tabIndex }: Props): React.JSX.Element {
  const { editor } = useEditorContext();
  const { align, rtl } = useEditorState(editor, (e) => {
    if (!e.isMounted) return { align: "start", rtl: e.dir === "rtl" };
    const { $from } = e.tiptap.state.selection;
    const dom = e.tiptap.view.domAtPos($from.pos).node;
    const el = dom.nodeType === 1 ? (dom as Element) : dom.parentElement; // as-ok: node type 1 is an element
    return {
      align: String($from.parent.attrs["textAlign"] ?? "start"),
      rtl: el?.matches(":dir(rtl)") ?? e.dir === "rtl",
    };
  });
  const now = ALIGN.find((a) => a === align) ?? "start";
  const icon = (a: (typeof ALIGN)[number]): IconName => {
    if (!rtl || a === "center" || a === "justify") return ALIGN_ICON[a];
    return a === "start" ? "align-end" : "align-start";
  };
  return (
    <MenuButton
      label={editor.t.t("align.label")}
      iconOnly
      {...(tabIndex === undefined ? {} : { tabIndex })}
      items={ALIGN.map((a) => ({
        id: a,
        label: editor.t.t(`align.${a}`),
        icon: <Icon name={icon(a)} />,
        checked: a === now,
      }))}
      onSelect={(id) => {
        const next = ALIGN.find((a) => a === id);
        if (next) editor.commands.setTextAlign({ align: next });
        return true;
      }}
    >
      <Icon name={icon(now)} />
    </MenuButton>
  );
}

/** One place for color: the words, and what is behind them. */
export function ColorsMenu({ tabIndex }: Props): React.JSX.Element {
  const { editor, rootRef, ui } = useEditorContext();
  const state = useActiveState();
  const text = useRecentColors("text");
  const highlight = useRecentColors("highlight");
  const [root, setRoot] = useState<Element | null>(null);
  const apply = (kind: ColorKind, value: string): void => {
    applyColor(editor, kind, value);
    (kind === "text" ? text : highlight)[1](value);
    editor.focus();
  };
  const customText = useColorInput("#c52b30", (hex) => apply("text", hex));
  const customFill = useColorInput("#ffe066", (hex) => apply("highlight", hex));
  const t = editor.t;
  const offered = (["text", "highlight"] as const).filter((kind) =>
    editor.features.has(kind === "text" ? "textColor" : "highlight"),
  );
  const now = {
    text: currentColor(editor, state, "text"),
    highlight: currentColor(editor, state, "highlight"),
  };
  const items = offered.flatMap((kind) =>
    colorEntries(editor, kind, {
      current: now[kind],
      recent: (kind === "text" ? text : highlight)[0],
      root,
      own: ui?.colors,
      custom: t.t(kind === "text" ? "style.customText" : "style.customHighlight"),
      prefix: `${kind}:`,
    }),
  );
  return (
    <>
      <MenuButton
        label={t.t("editor.colors")}
        iconOnly
        {...(tabIndex === undefined ? {} : { tabIndex })}
        items={items}
        onOpen={() => {
          text[2]();
          highlight[2]();
          setRoot(rootRef.current);
        }}
        onSelect={(id) => {
          const [kind, value] = id.split(":");
          const on: ColorKind = kind === "highlight" ? "highlight" : "text";
          if (value === "custom") {
            (on === "text" ? customText : customFill).pick();
            return false;
          }
          apply(on, value ?? "default");
          return true;
        }}
      >
        <span
          className="satrain-ink"
          style={{
            // On a highlight the letter is as dark as the words are there, in both themes.
            ...(now.highlight === "default"
              ? {}
              : {
                  background: cssOf(now.highlight, "highlight"),
                  color: "var(--satrain-mark-ink)",
                }),
            ...(now.text === "default" ? {} : { color: cssOf(now.text, "text") }),
          }}
        >
          {editor.dir === "rtl" ? "ع" : "A"}
        </span>
      </MenuButton>
      {customText.input}
      {customFill.input}
    </>
  );
}

/** What is wanted now and then: the controls given, the font, its size, and a way back to plain text. */
export function MoreMenu({
  tabIndex,
  controls,
  run,
}: Props & {
  readonly controls: readonly ToolbarCustomItem[];
  readonly run: (item: ToolbarCustomItem) => void;
}): React.JSX.Element {
  const { editor } = useEditorContext();
  const state = useActiveState();
  const fonts = useFonts();
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const custom = useCustomSize(() => button);
  const t = editor.t;
  const row = (item: ToolbarCustomItem): MenuEntry => ({
    id: item.id,
    label: item.label,
    icon: item.glyph ?? <Icon name={item.icon ?? "more"} />,
    ...(item.pressed ? { checked: item.pressed(state) } : {}),
    disabled: !(item.can?.(editor, state) ?? true),
    ...(item.shortcut ? { hint: shortcutHint(editor, item.shortcut) } : {}),
  });
  const sub = (kind: string, entries: readonly MenuEntry[]): readonly MenuEntry[] =>
    entries.map((e) => ({ ...e, id: `${kind}:${e.id}` }));
  const type: MenuEntry[] = [];
  if (editor.features.has("fontFamily"))
    type.push({
      id: "m-family",
      label: t.t("mark.fontFamily"),
      icon: <Icon name="font" />,
      children: sub("family", familyEntries(editor, state, fonts)),
    });
  if (editor.features.has("fontSize"))
    type.push({
      id: "m-size",
      label: t.t("mark.fontSize"),
      icon: <Icon name="font-size" />,
      children: sub("size", [
        ...sizeEntries(editor, state),
        { kind: "separator", id: "s" },
        { id: "custom", label: t.t("style.customSize") },
      ]),
    });
  const clear = controls.filter((c) => c.id === "clearFormatting").map(row);
  const first = controls.filter((c) => c.id !== "clearFormatting").map(row);
  const groups = [first, type, clear].filter((g) => g.length > 0);
  const items = groups.flatMap((g, i) =>
    i === 0 ? g : [{ kind: "separator" as const, id: `s-${i}` }, ...g],
  );
  const select = (id: string): boolean => {
    const [kind, value = ""] = id.split(":");
    if (kind === "family") {
      if (value === "default") editor.commands.unsetFontFamily();
      else editor.commands.setFontFamily({ family: value });
    } else if (kind === "size") {
      if (value === "custom") {
        custom.ask();
        return false;
      }
      if (value === "default") editor.commands.unsetFontSize();
      else if (value !== "current") editor.commands.setFontSize({ size: value });
    } else {
      const item = controls.find((c) => c.id === id);
      if (item) run(item);
      return id !== "link";
    }
    return true;
  };
  return (
    <>
      <MenuButton
        label={t.t("editor.more")}
        iconOnly
        buttonRef={setButton}
        {...(tabIndex === undefined ? {} : { tabIndex })}
        items={items}
        onSelect={select}
      >
        <Icon name="more" />
      </MenuButton>
      {custom.field}
    </>
  );
}
