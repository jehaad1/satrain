import {
  Decoration,
  DecorationSet,
  KernelExtensionBuilder,
  Plugin,
  PluginKey,
} from "../../kernel/index.ts";
import { locateBlocks } from "../../presence/locate.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";

/** Names a host may flag blocks with (each renders `data-flag-<name>`; styled in `@satrain/styles`). */
export const FLAG_NAMES = [
  "ai-pending",
  "ai-active",
  "ai-working",
  "ai-fresh",
  "highlight",
  "commented",
] as const;
/** One flag name. */
export type FlagName = (typeof FLAG_NAMES)[number];

/** Transaction meta: `{ name, ids }` replaces the blocks carrying that flag. */
export const FLAGS_META = "satrain:flags";

/** Plugin key (state: flag → block ids). */
export const flagsKey: PluginKey<FlagState> = new PluginKey("satrainFlags");

/** Flagged block ids per flag, plus the decorations that draw them. */
export interface FlagState {
  readonly ids: ReadonlyMap<FlagName, readonly string[]>;
  readonly decorations: DecorationSet;
}

const EMPTY: FlagState = { ids: new Map(), decorations: DecorationSet.empty };

/**
 * Transient block markers (decorations, never document content): the AI review cards highlight the blocks they would
 * change (`data-flag-ai-pending`), the blocks a request is about shimmer while it runs (`data-flag-ai-working`) and glow
 * once when its answer lands (`data-flag-ai-fresh`), the agent's "cursor" marks the block it is editing (`data-flag-ai-active`), and a block of
 * words with the sign of its comments in its corner keeps its lines out of there (`data-flag-commented`).
 * Positions are re-resolved from block ids when the flags change or a block moves, and mapped through edits otherwise.
 */
export const flags: FeatureDefinition<"flags"> = /* @__PURE__ */ defineFeature({
  id: "flags",
  group: "system",
  extensions: () => [
    KernelExtensionBuilder.create({
      name: "satrainFlags",
      addProseMirrorPlugins() {
        return [
          new Plugin<FlagState>({
            key: flagsKey,
            state: {
              init: () => EMPTY,
              apply(tr, value, _old, state) {
                const meta = tr.getMeta(FLAGS_META) as
                  | { name: FlagName; ids: readonly string[] }
                  | undefined;
                if (!meta && (!tr.docChanged || value.ids.size === 0)) return value;
                const ids = new Map(value.ids);
                if (!meta) {
                  let isGone = false;
                  const decorations = value.decorations.map(tr.mapping, tr.doc, {
                    onRemove: () => {
                      isGone = true;
                    },
                  });
                  // (A block that moved was taken away and written again.)
                  if (!isGone) return { ids, decorations };
                } else if (meta.ids.length === 0) ids.delete(meta.name);
                else ids.set(meta.name, meta.ids);
                const wanted = new Set([...ids.values()].flat());
                const located = locateBlocks(state.doc, wanted);
                const decorations: Decoration[] = [];
                for (const [name, list] of ids)
                  for (const id of list) {
                    const at = located.get(id);
                    if (at)
                      decorations.push(
                        Decoration.node(at.pos, at.pos + at.size, { [`data-flag-${name}`]: "" }),
                      );
                  }
                return { ids, decorations: DecorationSet.create(state.doc, decorations) };
              },
            },
            props: { decorations: (state) => flagsKey.getState(state)?.decorations ?? null },
          }),
        ];
      },
    }),
  ],
});
