import { blockIdExtension } from "../../ids/block-id-plugin.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";

/** Synchronous, O(changed) block ids. Always enabled. */
export const blockIds: FeatureDefinition<"blockIds"> = /* @__PURE__ */ defineFeature({
  id: "blockIds",
  group: "system",
  extensions: (ctx) => [blockIdExtension(ctx.newId)],
});
