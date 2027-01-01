import { arMore } from "./locales/ar.ts";
import { arBlocks } from "./locales/ar-blocks.ts";
import { enMore } from "./locales/en.ts";
import { enBlocks } from "./locales/en-blocks.ts";
import { join } from "./locales/join.ts";
import type { MessageTree } from "./types.ts";

/**
 * The words of menus, panels and dialogs in every built-in language, for `editor.t.extend(MORE_MESSAGES)`. The full
 * `createEditor` adds them itself; an editor from `@satrain/core/lean` starts with {@link FIRST_LOCALES} only.
 *
 * @example
 * ```ts
 * editor.t.extend(MORE_MESSAGES);
 * editor.t.t("comment.title");
 * ```
 * @since 0.1.0
 */
export const MORE_MESSAGES: Readonly<Record<string, MessageTree>> = {
  en: /* @__PURE__ */ join(enBlocks, enMore),
  ar: /* @__PURE__ */ join(arBlocks, arMore),
};
