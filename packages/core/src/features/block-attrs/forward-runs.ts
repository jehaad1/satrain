import { strongDir } from "../../internal/lazy-marks.ts";
import type { ProseNode } from "../../kernel/index.ts";

/**
 * What reads from the left also in a line that reads from the right, and that the Unicode rules turn around there: a
 * phone number in groups (from its `+` or first 0), an amount with a sign, a date that begins with the year.
 */
// module-state-ok: immutable pattern (only used by `matchAll` and `replaceAll`, which keep no place in it)
export const FORWARD: RegExp =
  /(?<![\p{L}\p{N}.,+-])(?:\+[\d٠-٩]+(?:[ ()-]{1,2}[\d٠-٩]+)+|\(?[0٠](?:[ ()-]{0,2}[\d٠-٩]){6,}|[+−-][$€£]?\d+(?:[.,]\d+)*%?|\d{4}-\d\d-\d\d)(?![\p{L}\p{N}])/gu;

/** A link whose words are not Arabic reads forward whole: `https://example.com/a/` had its last stroke in front. */
export const isAddress = ({ text = "", marks }: ProseNode): boolean =>
  strongDir(text) !== "rtl" && marks.some((mark) => mark.type.name === "link");

/** The blocks of running text, whose line direction comes from their first strong letter. */
// module-state-ok: immutable pattern
export const TEXT: RegExp = /^(paragraph|heading|toggleSummary)$/;
