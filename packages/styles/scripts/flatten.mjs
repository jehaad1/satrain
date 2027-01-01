// Turn the layered stylesheet into an UNLAYERED one for hosts whose resets are unlayered (Tailwind v3, normalize.css,
// "reset everything" sheets) and for `<satrain-editor>`, which may stand in any page. Unlayered host rules beat every
// layered rule, so the flat build drops the `@layer` wrappers and adds the weight of a class and an element to every
// selector: enough for a reset's `h1`, `[type=button]` and `button:hover` when it is imported after them. Every selector
// gets the same, so between our own rules nothing changes and the two builds look alike.

// The variables get nothing: no reset sets them, and without weight a page's `.satrain-root { --satrain-accent: teal }`
// wins wherever it is loaded.
const VARIABLES = /^@layer\s+satrain\.tokens\s*$/;
// `:where(.satrain-root) :where(button)` is a default for bare elements: it must stay below the class of any part.
const BARE = ":where(.satrain-root) :where(";
const WEIGHT = ":not(.satrain-none i)";
// At-rules that hold rules. The others (`@keyframes`, `@font-face`, `@property`) hold no selectors of ours.
const GROUP = /^@(media|supports|container|starting-style)\b/;

/** The index of the bracket that closes the one at `open`; strings are stepped over. */
function closing(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      i = css.indexOf(ch, i + 1);
      if (i === -1) break;
    } else if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if ((ch === "}" || ch === ")" || ch === "]") && --depth === 0) return i;
  }
  throw new Error(`Unclosed bracket: ${css.slice(open, open + 80)}`);
}

/** `text` cut at the commas (or before the first `::`) that stand outside brackets. */
function topLevel(text, find) {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(" || text[i] === "[") i = closing(text, i);
    else if (text.startsWith(find, i)) return i;
  }
  return -1;
}

function weigh(selectors) {
  const out = [];
  for (let rest = selectors; rest !== ""; ) {
    const comma = topLevel(rest, ",");
    const one = (comma === -1 ? rest : rest.slice(0, comma)).trim();
    rest = comma === -1 ? "" : rest.slice(comma + 1);
    if (one === "") continue;
    if (one.startsWith(BARE)) {
      out.push(`:where(.satrain-root) :is(${one.slice(BARE.length)}`);
      continue;
    }
    const pseudo = topLevel(one, "::");
    out.push(pseudo === -1 ? one + WEIGHT : one.slice(0, pseudo) + WEIGHT + one.slice(pseudo));
  }
  return out.join(",\n");
}

/** The rules without their layers, each with the weight of the flat build. */
export function flattenRules(css, weighed = true) {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const brace = css.indexOf("{", i);
    const semi = css.indexOf(";", i);
    if (semi !== -1 && (brace === -1 || semi < brace)) {
      const statement = css.slice(i, semi + 1);
      if (!statement.trim().startsWith("@layer")) out += statement; // `@layer a, b;`
      i = semi + 1;
      continue;
    }
    if (brace === -1) break;
    const end = closing(css, brace);
    const head = css.slice(i, brace).trim();
    const body = css.slice(brace + 1, end);
    if (head.startsWith("@layer")) out += flattenRules(body, !VARIABLES.test(head));
    else if (GROUP.test(head)) out += `\n${head} {${flattenRules(body, weighed)}}`;
    else out += `\n${weighed && !head.startsWith("@") ? weigh(head) : head} {${body}}`;
    i = end + 1;
  }
  return out;
}

// What a page says about bare elements (`div { color: green }`, `svg { border }`) and the editor's own rules do not
// mention. Each of these has the weight of one element, so it wins over such a rule by coming later, and loses to every
// class, the page's own blocks and slots included.
const BARE_ELEMENTS = `
:where(.satrain-root) :is(p, div, span, a, button, input, textarea, select, label, section, nav, aside, header, footer, svg, img, video) {
  color: inherit;
  letter-spacing: inherit;
  text-indent: inherit;
  text-shadow: inherit;
  text-transform: inherit;
  word-spacing: inherit;
}
:where(.satrain-root) :is(p, div, span, a, label, section, nav) {
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}
:where(.satrain-root) :is(p, div, section, nav) {
  background: none;
}
:where(.satrain-root) :is(svg, img, video) {
  border: 0;
  box-shadow: none;
}
`;

/**
 * `guard.css` for the sheet without layers: with no layer to go back to, the elements go back to the browser's own look,
 * and the editor's rules, which weigh more, say the rest. Pictures keep theirs: `revert` would drop their attributes.
 */
function flattenGuard(guard) {
  const rest = guard
    .replace(/\s(img|video|audio),/g, "")
    .replaceAll(":not(html,", ":not(svg, img, video, canvas, iframe,")
    .replaceAll("revert-layer", "revert")
    // Under the pointer and with the focus the editor's rules are heavy enough by themselves.
    .replace(/&(:is\(a\))?:is\(:hover[^}]*\}/g, "");
  return `${rest}
html body :where(.satrain-root [class*="satrain-"], .satrain-prose li > label > *):is(button, input, select, textarea) {
  box-sizing: inherit;
  color: inherit;
  font: inherit;
}
:where(.satrain-prose [contenteditable="false"])${WEIGHT} {
  -webkit-user-modify: read-only;
}
`;
}

/** The unlayered build of the given sources (already comment-stripped and joined) and of `guard.css`. */
export function flatten(css, guard) {
  return BARE_ELEMENTS + flattenGuard(guard) + flattenRules(css);
}
