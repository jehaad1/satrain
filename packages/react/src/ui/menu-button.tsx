import { type ReactNode, useContext, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { MenuGate, warmMenu } from "../lazy/menu-gate.tsx";
import { DockContext } from "./dock-context.ts";
import { Icon } from "./icon.tsx";
import type { MenuEntry } from "./menu.tsx";

/** Props of {@link MenuButton}. */
export interface MenuButtonProps {
  /** What the button is for: its accessible name, its tooltip and the name of the list. */
  readonly label: string;
  /** What the button shows (an icon, or the current choice in words). */
  readonly children: ReactNode;
  readonly items: readonly MenuEntry[];
  /** A choice was made; the list is closed and the text has the focus again unless this returns `false`. */
  readonly onSelect: (id: string) => boolean | undefined;
  readonly onOpen?: () => void;
  /** The button is only an icon (square), without the small arrow. */
  readonly iconOnly?: boolean;
  readonly tabIndex?: number;
  readonly itemRole?: "menuitem" | "menuitemradio";
  readonly buttonRef?: (el: HTMLButtonElement | null) => void;
  /** Added next to `satrain-menu`. */
  readonly className?: string;
}

/** A button of a toolbar that opens a list and gives the focus back to the text after a choice. */
export function MenuButton({
  label,
  children,
  items,
  onSelect,
  onOpen,
  iconOnly = false,
  tabIndex,
  itemRole,
  buttonRef,
  className,
}: MenuButtonProps): React.JSX.Element {
  const { editor } = useEditorContext();
  const editable = useEditorState(editor, (e) => e.isEditable, Object.is);
  /** The docked toolbar is there for the text and goes without it, so its buttons never keep the focus. */
  const docked = useContext(DockContext) !== null;
  const [wanted, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);
  const open = wanted && editable;
  return (
    <>
      <button
        ref={(el) => {
          button.current = el;
          buttonRef?.(el);
        }}
        type="button"
        className="satrain-btn"
        data-variant="ghost"
        {...(iconOnly ? { "data-icon-only": "" } : { "data-menu": "" })}
        aria-label={label}
        data-tip={label}
        aria-haspopup="menu"
        aria-disabled={!editable}
        aria-expanded={open}
        {...(tabIndex === undefined ? {} : { tabIndex })}
        onPointerEnter={warmMenu}
        onFocus={warmMenu}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open && editable);
        }}
      >
        {children}
        {iconOnly ? null : <Icon name="chevron-down" />}
      </button>
      <MenuGate
        open={open}
        beside
        anchor={button.current}
        items={items}
        {...(itemRole ? { itemRole } : {})}
        {...(className ? { className } : {})}
        onSelect={(id) => {
          setOpen(false);
          if (onSelect(id) !== false) editor.focus();
        }}
        onDismiss={(reason) => {
          setOpen(false);
          // A press elsewhere already says where the focus goes.
          if (reason === "outside") return;
          if (docked) editor.focus();
          else button.current?.focus();
        }}
        placement="bottom-start"
        label={label}
      />
    </>
  );
}
