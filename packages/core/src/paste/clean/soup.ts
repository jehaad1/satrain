import { elementsOf, isBlockTag, isSatrainMarkup, retag, unwrap } from "./dom.ts";
import { isEmojiText } from "./images.ts";

/** Blocks no feature reads by name: they are handled like a `div`, so their words keep a line of their own. */
// module-state-ok: immutable lookup table
const PLAIN_BLOCKS = new Set([
  "DIV",
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "CENTER",
  "DD",
  "DL",
  "DT",
  "FIELDSET",
  "FOOTER",
  "FORM",
  "HEADER",
  "HGROUP",
  "LEGEND",
  "MAIN",
  "NAV",
  "SEARCH",
  "SECTION",
]);
// module-state-ok: immutable lookup table
const ALWAYS_UNWRAP = new Set(["FONT", "BDI", "BDO", "WBR", "LABEL", "SMALL", "BIG", "TT"]);

const isWrapper = (el: Element): boolean =>
  el.tagName.includes(":") || el.tagName.includes("-") || ALWAYS_UNWRAP.has(el.tagName);

/** Notion `figure.callout` → Satrain callout (icon cell → `data-icon`, the rest → `.satrain-callout__body`). */
function notionCallout(el: Element): void {
  const aside = retag(el, "aside");
  aside.setAttribute("class", "satrain-callout");
  aside.setAttribute("role", "note");
  aside.removeAttribute("style");
  const first = aside.firstElementChild;
  const glyph = first?.textContent?.trim() ?? "";
  if (first && isEmojiText(glyph)) {
    aside.setAttribute("data-icon-kind", "emoji");
    aside.setAttribute("data-icon", glyph);
    first.remove();
  }
  const body = aside.ownerDocument.createElement("div");
  body.className = "satrain-callout__body";
  while (aside.firstChild) body.appendChild(aside.firstChild);
  aside.appendChild(body);
}

/** Elements that are a block or hold one, however deep (`<b><p>…</p></b>`). One walk up per block, stopped early. */
function blockHolders(root: Element, elements: readonly Element[]): ReadonlySet<Node> {
  const found = new Set<Node>();
  // The columns of a sheet have no words, and a format around the whole table stands beside them.
  for (const el of elements)
    if (isBlockTag(el) || PLAIN_BLOCKS.has(el.tagName) || /^(?:IMG|COLGROUP)$/.test(el.tagName))
      for (let n: Element | null = el; n && n !== root && !found.has(n); n = n.parentElement)
        found.add(n);
  return found;
}

/** Wrap one run of loose words in a paragraph; breaks alone are one empty line, spaces alone are nothing. */
function wrapRun(run: readonly ChildNode[], before: ChildNode | null): void {
  const first = run[0];
  const doc = first?.ownerDocument;
  if (!first || !doc) return;
  const isWords = run.some((n) => (n.textContent ?? "").trim() !== "" || isMark(n));
  if (!isWords && !run.some((n) => n.nodeName === "BR")) {
    for (const n of run) n.remove();
    return;
  }
  const p = doc.createElement("p");
  first.before(p);
  if (isWords) p.append(...run);
  else for (const n of run) n.remove();
  // `<span>words</span></p>`: the parser makes an empty paragraph of the closing tag that has no beginning.
  if (isWords && before?.nodeName === "P") {
    const next = before as Element; // as-ok: checked by its name
    if (next.childNodes.length === 0 && next.attributes.length === 0) next.remove();
  }
}

/** An element without words that still means something (a mention, a formula). */
const isMark = (node: ChildNode): boolean => {
  if (node.nodeType !== 1) return false;
  const el = node as Element; // as-ok: node type 1 is an element
  return isSatrainMarkup(el) || el.querySelector("[class*='satrain-']") !== null;
};

/**
 * Words that stand beside a block get a paragraph of their own (EC-PST-35). A copy that starts in the middle of a
 * paragraph begins with such words, and the parser would take them for the whole paste and drop the blocks after
 * them; between two wrappers they would be glued to their neighbors.
 */
function separateRuns(root: Element, elements: readonly Element[]): void {
  const holders = blockHolders(root, elements);
  for (const el of [root, ...elements]) {
    const mixed =
      el === root ||
      (!isSatrainMarkup(el) &&
        (PLAIN_BLOCKS.has(el.tagName) || (holders.has(el) && !isBlockTag(el))));
    if (!mixed) continue;
    const children = Array.from(el.childNodes);
    if (!children.some((n) => holders.has(n))) continue;
    let run: ChildNode[] = [];
    for (const child of children) {
      if (!holders.has(child)) {
        run.push(child);
        continue;
      }
      wrapRun(run, child);
      run = [];
    }
    wrapRun(run, null);
  }
}

/** An empty line of a page is written `<p><br></p>`: the break is not a second line. */
function emptyLines(elements: readonly Element[]): void {
  for (const el of elements)
    if (/^(?:P|DIV|H[1-6])$/.test(el.tagName) && el.childNodes.length === 1)
      if (el.firstChild?.nodeName === "BR") {
        const line = el.tagName === "DIV" ? retag(el, "p") : el;
        line.replaceChildren();
      }
}

/** `div` handling: quotes, paragraphs for inline-only content, plain wrappers disappear. */
function flattenDiv(el: Element, holders: ReadonlySet<Node>): void {
  const cls = el.getAttribute("class") ?? "";
  if (/gmail_quote/.test(cls)) retag(el, "blockquote");
  else if (/moz-cite-prefix|OutlookMessageHeader/.test(cls)) retag(el, "p");
  else if (Array.from(el.childNodes).some((n) => holders.has(n) || n.nodeName === "P")) unwrap(el);
  else if ((el.textContent ?? "") === "" && el.querySelector("img,br") === null) el.remove();
  else {
    const p = retag(el, "p");
    for (const a of Array.from(p.attributes))
      if (a.name !== "dir" && a.name !== "style") p.removeAttribute(a.name);
  }
}

/** A `span` only survives when something in the schema can read it (language/direction, KaTeX, `data-*`). */
const spanMatters = (el: Element): boolean =>
  el.hasAttribute("dir") ||
  el.hasAttribute("lang") ||
  /(^|\s)katex(\s|$)/.test(el.getAttribute("class") ?? "") ||
  Array.from(el.attributes).some((a) => a.name.startsWith("data-"));

function flattenOne(el: Element, holders: ReadonlySet<Node>): void {
  if (isWrapper(el)) unwrap(el);
  else if (el.tagName === "FIGURE" && /(^|\s)callout(\s|$)/.test(el.getAttribute("class") ?? ""))
    notionCallout(el);
  else if (PLAIN_BLOCKS.has(el.tagName)) flattenDiv(el, holders);
  else if (el.tagName === "SPAN" && !spanMatters(el)) unwrap(el);
}

/**
 * Generic "div soup" normalization (EC-PST-03): wrapper elements disappear, inline-only `div`s become paragraphs,
 * `div.gmail_quote` / Outlook quotes become blockquotes, Notion callouts become Satrain callouts, custom elements
 * (`google-sheets-html-origin`) and namespaced Word tags (`o:p`) are unwrapped. Satrain's own markup is left alone.
 */
export function flattenSoup(root: Element): void {
  emptyLines(elementsOf(root));
  separateRuns(root, elementsOf(root));
  const elements = elementsOf(root);
  const holders = blockHolders(root, elements);
  for (const el of elements) if (el.isConnected && !isSatrainMarkup(el)) flattenOne(el, holders);
}
