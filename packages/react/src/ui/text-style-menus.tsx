import { useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useFonts } from "../fonts/fonts.tsx";
import { useActiveState } from "../hooks/use-editor-state.ts";
import { useColorInput } from "./color-input.tsx";
import { useCustomSize } from "./custom-size.tsx";
import { Icon } from "./icon.tsx";
import { MenuButton } from "./menu-button.tsx";
import {
  applyColor,
  type ColorKind,
  colorEntries,
  cssOf,
  currentColor,
  familyEntries,
  familyName,
  sizeEntries,
  useRecentColors,
} from "./style-choices.ts";

interface ValueMenuProps {
  readonly tabIndex?: number;
}

/** Text color: token swatches, "Default", and a native color input for any other hex value. */
export function ColorMenu({ tabIndex }: ValueMenuProps): React.JSX.Element {
  return <ColorPicker kind="text" {...(tabIndex === undefined ? {} : { tabIndex })} />;
}

/**
 * Highlight color: the same swatches on the highlight tints, "Default" removes the highlight, and a custom
 * color that would make the text hard to read is flagged like a text color that is hard to read on the page.
 */
export function HighlightMenu({ tabIndex }: ValueMenuProps): React.JSX.Element {
  return <ColorPicker kind="highlight" {...(tabIndex === undefined ? {} : { tabIndex })} />;
}

function ColorPicker({
  kind,
  tabIndex,
}: ValueMenuProps & { readonly kind: ColorKind }): React.JSX.Element {
  const { editor, rootRef, ui } = useEditorContext();
  const state = useActiveState();
  const [recent, remember, reload] = useRecentColors(kind);
  const [root, setRoot] = useState<Element | null>(null);
  const t = editor.t;
  const text = kind === "text";
  const current = currentColor(editor, state, kind);
  const apply = (value: string): void => {
    applyColor(editor, kind, value);
    remember(value);
    editor.focus();
  };
  const custom = useColorInput(text ? "#c52b30" : "#ffe066", apply);
  const bar =
    current === "default" ? (text ? "var(--satrain-fg)" : "transparent") : cssOf(current, kind);
  return (
    <>
      <MenuButton
        label={t.t(text ? "mark.textColor" : "mark.highlightColor")}
        iconOnly
        {...(tabIndex === undefined ? {} : { tabIndex })}
        items={colorEntries(editor, kind, {
          current,
          recent,
          root,
          own: ui?.colors,
          custom: t.t("style.custom"),
        })}
        onOpen={() => {
          reload();
          setRoot(rootRef.current);
        }}
        onSelect={(id) => {
          if (id !== "custom") apply(id);
          else custom.pick();
          return id !== "custom";
        }}
      >
        <span className="satrain-color-button">
          <Icon name={text ? "text-color" : "highlight"} />
          <span className="satrain-color-bar" style={{ background: bar }} />
        </span>
      </MenuButton>
      {custom.input}
    </>
  );
}

/** Font size: the scale tokens plus "Default"; a custom pixel size set elsewhere shows as is. */
export function FontSizeMenu({ tabIndex }: ValueMenuProps): React.JSX.Element {
  const { editor } = useEditorContext();
  const state = useActiveState();
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const custom = useCustomSize(() => button);
  const t = editor.t;
  return (
    <>
      <MenuButton
        label={t.t("mark.fontSize")}
        buttonRef={setButton}
        {...(tabIndex === undefined ? {} : { tabIndex })}
        items={[
          ...sizeEntries(editor, state),
          { kind: "separator", id: "s-size" },
          { id: "custom-size", label: t.t("style.customSize") },
        ]}
        onSelect={(id) => {
          if (id === "custom-size") {
            custom.ask();
            return false;
          }
          if (id === "default") editor.commands.unsetFontSize();
          else if (id !== "current") editor.commands.setFontSize({ size: id });
          return true;
        }}
      >
        <Icon name="font-size" />
      </MenuButton>
      {custom.field}
    </>
  );
}

/** Font family: `sans`, `serif`, `mono` and host ids (`families`), plus "Default". */
export function FontFamilyMenu({
  tabIndex,
  families,
}: ValueMenuProps & { readonly families?: readonly string[] }): React.JSX.Element {
  const { editor } = useEditorContext();
  const state = useActiveState();
  const fonts = useFonts();
  const t = editor.t;
  const current = state.textStyle.family ?? "";
  return (
    <MenuButton
      label={t.t("mark.fontFamily")}
      {...(tabIndex === undefined ? {} : { tabIndex })}
      items={familyEntries(editor, state, fonts, families)}
      onSelect={(id) => {
        if (id === "default") editor.commands.unsetFontFamily();
        else editor.commands.setFontFamily({ family: id });
        return true;
      }}
    >
      <span data-font={current || undefined}>
        {current ? familyName(editor, fonts, current) : t.t("style.default")}
      </span>
    </MenuButton>
  );
}
