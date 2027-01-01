import type { SatrainEditor } from "@satrain/core";
import type { ColorChoices } from "../context/ui.ts";
import { backgroundOf, offeredColors } from "../ui/color-tokens.ts";
import type { MenuEntry } from "../ui/menu.tsx";

/** The swatch row for cell backgrounds; ids are `bg:<color>` (`default` clears). `current` is the shared background. */
export function cellColorEntry(
  editor: SatrainEditor,
  current: string | null,
  own?: ColorChoices,
): MenuEntry {
  const t = editor.t;
  const now = (current ?? "default").replace(/-bg$/, "");
  return {
    kind: "swatches",
    id: "g-bg",
    label: t.t("table.cellColor"),
    swatches: offeredColors(editor, own, now).map(({ value: c, label }) => ({
      id: `bg:${c}`,
      label,
      css: c === "default" ? "transparent" : c.startsWith("#") ? c : `var(--satrain-${c}-bg)`,
      checked: c === now,
    })),
  };
}

/** Apply a `bg:<color>` choice to the selected cells. */
export function applyCellColor(editor: SatrainEditor, id: string): boolean {
  if (!id.startsWith("bg:")) return false;
  return Boolean(editor.commands.setCellAttribute("background", backgroundOf(id.slice(3))));
}
