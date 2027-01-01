import type { ReactNode } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useActiveState } from "../hooks/use-editor-state.ts";
import { AlignMenu, ColorsMenu, MoreMenu, TurnIntoMenu } from "./format-menus.tsx";
import { HeadingMenu } from "./heading-menu.tsx";
import { opens } from "./press.ts";
import { IconButton, Separator } from "./primitives.tsx";
import { ColorMenu, FontFamilyMenu, FontSizeMenu, HighlightMenu } from "./text-style-menus.tsx";
import {
  type BubbleItem,
  controlOf,
  isMenuId,
  isOffered,
  menuFeature,
  type ToolbarCustomItem,
  type ToolbarItemId,
  type ToolbarMenuId,
} from "./toolbar-items.ts";
import { shortcutHint } from "./ui-shortcuts.ts";

/** What `more` holds unless the bar shows it already. */
const REST: readonly Exclude<ToolbarItemId, ToolbarMenuId>[] = [
  "underline",
  "strike",
  "code",
  "subscript",
  "superscript",
  "clearFormatting",
];

// module-state-ok: immutable lookup, never mutated
const MENUS = {
  heading: HeadingMenu,
  align: AlignMenu,
  colors: ColorsMenu,
  textColor: ColorMenu,
  highlightColor: HighlightMenu,
  fontSize: FontSizeMenu,
  fontFamily: FontFamilyMenu,
} as const;

type Run = (spec: ToolbarCustomItem) => void;

/** One button of the bar: a press leaves the focus and the selection in the text. */
function BarButton({ spec, run }: { readonly spec: ToolbarCustomItem; readonly run: Run }) {
  const { editor, linkOpen } = useEditorContext();
  const state = useActiveState();
  const disabled = spec.can ? !spec.can(editor, state) : false;
  return (
    <IconButton
      data-tool={spec.id}
      icon={spec.icon}
      glyph={spec.glyph}
      label={spec.label}
      {...(spec.mirror ? { mirror: true } : {})}
      {...(disabled ? { "aria-disabled": true } : {})}
      {...(spec.shortcut ? { shortcut: shortcutHint(editor, spec.shortcut) } : {})}
      {...(spec.pressed ? { pressed: spec.pressed(state) } : {})}
      {...(spec.id === "link" ? opens(linkOpen) : {})}
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        if (!disabled) run(spec);
      }}
    />
  );
}

/** The controls of the list that this editor has, with a line between the groups that are left. */
export function useBubbleParts(list: readonly BubbleItem[], narrow: boolean): readonly ReactNode[] {
  const { editor, openLink } = useEditorContext();
  const run: Run = (spec) => {
    spec.run(editor, { openLink });
    if (spec.id !== "link") editor.focus();
  };
  const offered = (id: Exclude<ToolbarItemId, ToolbarMenuId>): readonly ToolbarCustomItem[] => {
    const spec = controlOf(editor, id);
    return isOffered(editor, spec) && (id !== "comment" || editor.comments.store !== null)
      ? [spec]
      : [];
  };
  const menu = (id: ToolbarMenuId): ReactNode => {
    if (!editor.features.has(menuFeature(id))) return null;
    if (id === "turnInto") return <TurnIntoMenu key={id} tabIndex={-1} compact={narrow} />;
    const Part = MENUS[id];
    return <Part key={id} tabIndex={-1} />;
  };
  const partsOf = (item: Exclude<BubbleItem, "|">): readonly ReactNode[] => {
    if (item === "more") {
      const rest = REST.filter((id) => !list.includes(id)).flatMap(offered);
      return [<MoreMenu key="more" tabIndex={-1} controls={rest} run={run} />];
    }
    if (typeof item === "string" && isMenuId(item)) return [menu(item)].filter(Boolean);
    const specs = typeof item === "string" ? offered(item) : isOffered(editor, item) ? [item] : [];
    return specs.map((spec) => <BarButton key={spec.id} spec={spec} run={run} />);
  };
  const out: ReactNode[] = [];
  let line = false;
  for (const item of list) {
    if (item === "|") {
      line = true;
      continue;
    }
    const parts = partsOf(item);
    if (parts.length === 0) continue;
    if (line && out.length > 0) out.push(<Separator key={`line-${out.length}`} />);
    line = false;
    out.push(...parts);
  }
  return out;
}
