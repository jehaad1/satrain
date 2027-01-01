import { type Finding, listFiles, read, rel } from "../finding.ts";

const PHYSICAL =
  /(^|[\s;{])(left|right|margin-left|margin-right|padding-left|padding-right|border-left|border-right|border-top-left-radius|border-top-right-radius|border-bottom-left-radius|border-bottom-right-radius)\s*:/;
const TEXT_ALIGN_PHYSICAL = /text-align\s*:\s*(left|right)\b/;
const FLOAT_PHYSICAL = /float\s*:\s*(left|right)\b/;
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch|oklab)\(/;
/** `~` before something that any block can be: a tag, an attribute or a pseudo-class, without a class or id of its own. */
const siblingsOfAll = (line: string): boolean => {
  const flat = line.replace(/\[[^\]]*\]/g, "[]").replace(/:not\([^()]*\)/g, ":not");
  return [...flat.matchAll(/~\s*([^\s,>+~{]+)/g)].some(([, next]) => !/[.#&]/.test(next ?? ""));
};
/**
 * What is in a box that changes with its neighbors (`:last-child`, `:has()`), named by no class or tag (`tr:last-child >
 * :first-child`): whenever something is added beside any box of the page, all that is in it is styled again.
 */
const INSIDE_A_NEIGHBOR =
  /:(?:(?:first|last|only)-child|has\((?:[^()]|\([^()]*\))*\))[\s)]*(?::[\w-]+)*[\s)]*(?:>\s*|(?<=\s))([*:[][^\s,>+~{]*)/;
const restylesAll = (line: string): boolean => {
  const next = INSIDE_A_NEIGHBOR.exec(line)?.[1]?.replace(/:not\(.*/, "");
  return next !== undefined && !/[.#&]|^:is\([a-z]/.test(next);
};
/** The one file that stands outside the layers. It may only hand elements back to them. */
const GUARD_FILE = /[\\/]guard\.css$/;
const TOKEN_FILES = /(tokens|palette\.generated|themes[\\/].*)\.css$/;

/**
 * CSS guardrails for `packages/styles`: no `!important`, logical properties only, no literal
 * colors outside token files, no `content-visibility` on content, no `~` in front of every element, and every rule inside `@layer satrain.*`.
 */
export function checkCss(root: string): Finding[] {
  const findings: Finding[] = [];
  const files = listFiles(root, /\.css$/).filter((f) => /packages[\\/]styles[\\/]src/.test(f));
  for (const file of files) {
    const text = read(file);
    const lines = text.split("\n");
    const isToken = TOKEN_FILES.test(file);
    const isGuard = GUARD_FILE.test(file);
    let depth = 0;
    let insideLayer = 0;
    lines.forEach((raw, i) => {
      const line = raw.replace(/\/\*.*?\*\//g, "");
      const allowed = /satrain-allow:/.test(raw);
      const add = (message: string) =>
        findings.push({
          check: "css",
          file: rel(root, file),
          line: i + 1,
          message,
          severity: "error",
        });
      if (/!important/.test(line)) add("`!important` is forbidden (use cascade layers).");
      if (!allowed) {
        if (PHYSICAL.test(line))
          add("Physical property: use logical properties (inline-start/end).");
        if (TEXT_ALIGN_PHYSICAL.test(line)) add("`text-align: left|right`: use start|end.");
        if (FLOAT_PHYSICAL.test(line)) add("`float: left|right`: use inline-start|inline-end.");
      }
      const select = /^\s*user-select\s*:\s*([\w-]+)/.exec(line)?.[1];
      if (select && !lines[i - 1]?.includes(`-webkit-user-select: ${select};`))
        add(
          "`user-select` alone does nothing in Safari: write `-webkit-user-select` right before it.",
        );
      if (!isToken && COLOR_LITERAL.test(line) && !allowed)
        add("Literal color outside token files: use a --satrain-* token.");
      if (/content-visibility\s*:\s*auto/.test(line))
        add(
          "`content-visibility: auto` is banned on editable content (the caret lands in the wrong place).",
        );
      if (!/;\s*$/.test(line) && siblingsOfAll(line))
        add(
          "`~` in front of any element: the browser looks at every block before each block. Name the parent, or give what follows a class.",
        );
      if (!/;\s*$/.test(line) && restylesAll(line))
        add(
          "A box that changes with its neighbors, and inside it no class or tag: one more element anywhere styles the whole page again. Name what is inside (`:is(td, th):first-child`).",
        );
      if (/@layer\s+satrain\.[\w.-]+\s*\{/.test(line)) insideLayer = depth + 1;
      for (const ch of line) {
        if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth < insideLayer) insideLayer = 0;
        }
      }
      if (isGuard && /^\s*[\w-]+\s*:\s[^;{]*;/.test(line) && !/:\s*revert-layer;/.test(line))
        add("Only `revert-layer` may stand outside the layers.");
      if (
        !isGuard &&
        depth === 0 &&
        insideLayer === 0 &&
        /^[^@\s/}][^{;]*\{/.test(line.trim()) &&
        !/^@/.test(line.trim())
      ) {
        add("Rule outside `@layer satrain.*`: wrap it in a cascade layer.");
      }
    });
  }
  return findings;
}
