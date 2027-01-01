import { type ReactNode, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { usePhone } from "../hooks/use-phone.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { MenuLevel } from "./menu-level.tsx";
import { itemAt } from "./menu-rows.ts";
import { Overlay, type OverlayProps } from "./overlay.tsx";

/** One selectable menu entry. */
export interface MenuItemSpec {
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  /** Keys that do the same thing (a shortcut), shown at the end of the item, always left to right. */
  readonly hint?: string | undefined;
  /** It takes something away: the row turns red when it is picked. */
  readonly danger?: boolean;
  /** Show the name in this font family (`serif`, or a host's font id). */
  readonly font?: string;
  /**
   * Entries one level down: they open in a list beside the row (on a phone in its place, with a way back) instead of
   * calling `onSelect`.
   *
   * @since 0.1.0
   */
  readonly children?: readonly MenuEntry[];
}

/** A non-interactive section heading. */
export interface MenuHeading {
  readonly kind: "heading";
  readonly id: string;
  readonly label: string;
}
/** A separator line. */
export interface MenuSeparator {
  readonly kind: "separator";
  readonly id: string;
}
/** A row of color swatches (each is a selectable item). */
export interface MenuSwatches {
  readonly kind: "swatches";
  readonly id: string;
  readonly label: string;
  /** `letter` is a color for words (a disc of ink); `fill` (default) one behind them (a patch, with `ink` on it). */
  readonly look?: "fill" | "letter";
  readonly swatches: readonly {
    readonly id: string;
    readonly label: string;
    /** A CSS color or picture; empty for "no color". */
    readonly css: string;
    /** The color of the letter on it, when it holds one. */
    readonly ink?: string;
    readonly checked?: boolean;
    /** Shown with a warning ring (e.g. low contrast); say why in `label`. */
    readonly warn?: boolean;
  }[];
}
/** Two lists beside each other need this much of the window (px). */
const BOTH = 520;

/** Anything a menu can contain. */
export type MenuEntry = MenuItemSpec | MenuHeading | MenuSeparator | MenuSwatches;

/** Props of {@link Menu}. */
export interface MenuProps
  extends Omit<OverlayProps, "className" | "role" | "children" | "manageFocus"> {
  readonly items: readonly MenuEntry[];
  readonly onSelect: (id: string) => void;
  /**
   * Default: `menuitemradio` for an item that says whether it is `checked`, `menuitem` for a plain action. With
   * `menuitem` such an item is a switch among actions (`menuitemcheckbox`), and the keys start at the first row.
   */
  readonly itemRole?: "menuitem" | "menuitemradio";
  /** Added next to `satrain-menu`. */
  readonly className?: string;
}

/**
 * Accessible menu (`role=menu`): ArrowUp/Down/Home/End, type-ahead, Enter/Space to select, Esc to dismiss.
 * An item with `children` opens a list beside it: at once under a resting pointer, or with Enter or the arrow toward the
 * inline end; Esc or the other arrow closes it. On a phone it takes the place of the first.
 * Supports section headings, separators and swatch rows. Uses roving highlight on a focusable container.
 * @example
 * ```tsx
 * import { Menu } from "@satrain/react";
 * import { useState } from "react";
 *
 * export function Sort() {
 *   const [button, setButton] = useState<HTMLButtonElement | null>(null);
 *   const [open, setOpen] = useState(false);
 *   return (
 *     <>
 *       <button type="button" ref={setButton} onClick={() => setOpen(true)}>Sort</button>
 *       <Menu
 *         open={open}
 *         anchor={button}
 *         label="Sort"
 *         items={[{ id: "name", label: "Name" }, { id: "date", label: "Date" }]}
 *         onSelect={(id) => save(id)}
 *         onDismiss={() => setOpen(false)}
 *       />
 *     </>
 *   );
 * }
 * ```
 */
export function Menu({
  items,
  onSelect,
  itemRole,
  className,
  ...overlay
}: MenuProps): React.JSX.Element | null {
  const ctx = useEditorContext();
  // On a phone there is no room beside a sheet: a level takes the place of the one before it, with a way back.
  // Nor is there in a window that is not as wide as two lists.
  const phone = usePhone();
  const inPlace = overlay.sheet !== false && (phone || (overlay.open && window.innerWidth < BOTH));
  /** The items gone into there, from the first level down. */
  const [path, setPath] = useState<readonly string[]>([]);
  const cameFrom = useRef<string | null>(null);
  const [open, setOpen] = useState(overlay.open);
  if (open !== overlay.open) {
    setOpen(overlay.open);
    if (path.length > 0) setPath([]);
  }
  const parent = inPlace ? itemAt(items, path) : undefined;
  const back = (): void => {
    cameFrom.current = path[path.length - 1] ?? null;
    setPath(path.slice(0, -1));
  };
  const deeper = (id: string): void => {
    cameFrom.current = null;
    setPath([...path, id]);
  };
  const { onDismiss } = overlay;
  return (
    <Overlay
      sheet
      {...overlay}
      className={className ? `satrain-menu ${className}` : "satrain-menu"}
      {...(onDismiss
        ? {
            onDismiss: (reason) => (reason === "escape" && parent ? back() : onDismiss(reason)),
          }
        : {})}
    >
      <MenuLevel
        key={parent?.id ?? ""}
        items={parent?.children ?? items}
        label={parent?.label ?? overlay.label}
        itemRole={itemRole}
        onSelect={onSelect}
        entered
        cameFrom={cameFrom.current}
        {...(inPlace ? { onDeeper: deeper } : {})}
        {...(parent
          ? {
              onLeave: back,
              back: { label: withAllMessages(ctx.editor.t).t("menu.back"), name: parent.label },
            }
          : {})}
      />
    </Overlay>
  );
}
