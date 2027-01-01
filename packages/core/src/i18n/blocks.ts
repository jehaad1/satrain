import { arBlocks } from "./locales/ar-blocks.ts";
import { enBlocks } from "./locales/en-blocks.ts";
import type { MessageTree } from "./types.ts";

/** The first words of the larger blocks, in the languages of `FIRST_LOCALES`; the features that show them bring them. */
export const BLOCK_WORDS: Readonly<Record<string, MessageTree>> = { en: enBlocks, ar: arBlocks };
