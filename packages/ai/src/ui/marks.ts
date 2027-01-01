import type { SatrainEditor } from "@satrain/core";
import { useEffect } from "react";

/** How long the glow of what has just been written lasts; the same as `satrain-ai-fresh` in the styles. */
const FRESH_MS = 1400;

/** The blocks that `from..to` touches shimmer while a request about them runs. */
export function useWorking(
  editor: SatrainEditor,
  on: boolean,
  range: { readonly from: number; readonly to: number } | null,
): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: where they are when it starts; the marks follow the blocks
  useEffect(() => {
    if (!on || !range) return;
    const touched = editor.agent
      .serializeBlocks()
      .filter((b) => range.from < b.to && range.to > b.from);
    editor.flags.set(
      "ai-working",
      touched.map((b) => b.id),
    );
    return () => editor.flags.clear("ai-working");
  }, [editor, on]);
}

/** Do `write`, and let every block that it changed or made glow once. */
export function withGlow<T>(editor: SatrainEditor, write: () => T): T {
  const before = new Map(editor.agent.serializeBlocks().map((b) => [b.id, b.markdown]));
  const result = write();
  const fresh = editor.agent
    .serializeBlocks()
    .filter((b) => before.get(b.id) !== b.markdown)
    .map((b) => b.id);
  if (fresh.length > 0) {
    editor.flags.set("ai-fresh", fresh);
    setTimeout(() => {
      if (!editor.isDestroyed) editor.flags.clear("ai-fresh");
    }, FRESH_MS);
  }
  return result;
}
