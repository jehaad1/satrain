import { firstCss } from "@satrain/styles/text/first";

/** The element is a block, like a textarea that fills its column; the rest is the editor's own stylesheet. */
const HOST = "satrain-editor{display:block}satrain-editor[hidden]{display:none}";

/** The part of the stylesheet that the first paint needs. */
export const css: string = `${HOST}\n${firstCss}`;

/** The rest: panels, chat, databases. Asked for as soon as there is an editor, before any of them can open. */
export const loadLaterCss = (): Promise<string> =>
  import("@satrain/styles/text/later").then((m) => m.laterCss);

// One parsed sheet per document and part, shared by every editor in it.
// module-state-ok: a cache keyed by document; it holds no editor state
const sheets = new WeakMap<Document, Map<string, CSSStyleSheet>>();

function sheetOf(doc: Document, view: Window & typeof globalThis, text: string): CSSStyleSheet {
  let own = sheets.get(doc);
  if (!own) {
    own = new Map();
    sheets.set(doc, own);
  }
  let sheet = own.get(text);
  if (!sheet) {
    sheet = new view.CSSStyleSheet();
    sheet.replaceSync(text);
    own.set(text, sheet);
  }
  return sheet;
}

/** Add `text` before the page's own sheets, after `previous`. */
function add(node: Node, text: string, part: "first" | "later"): void {
  const root = node.getRootNode();
  const doc = node.ownerDocument;
  if (!doc) return;
  const tree = root.nodeType === 11 && "host" in root ? (root as ShadowRoot) : doc; // as-ok: a fragment with a host is a ShadowRoot
  const view = doc.defaultView;
  if (view && "adoptedStyleSheets" in tree && "replaceSync" in view.CSSStyleSheet.prototype) {
    const sheet = sheetOf(doc, view, text);
    if (tree.adoptedStyleSheets.includes(sheet)) return;
    const all = [...tree.adoptedStyleSheets];
    all.splice(part === "later" ? all.indexOf(sheetOf(doc, view, css)) + 1 : 0, 0, sheet);
    tree.adoptedStyleSheets = all;
    return;
  }
  const parent = tree === doc ? doc.head : tree;
  const own = [...parent.children].filter((el) => el.hasAttribute("data-satrain-styles"));
  if (own.some((el) => el.getAttribute("data-satrain-styles") === part)) return;
  const style = doc.createElement("style");
  style.setAttribute("data-satrain-styles", part);
  style.textContent = text;
  if (part === "later" && own[0]) own[0].after(style);
  else parent.prepend(style);
}

/**
 * Give the tree `node` lives in (the page, or a shadow root) the editor's stylesheet, once. A constructed sheet needs no
 * `style-src 'unsafe-inline'`. The rules sit outside cascade layers, so a page's reset does not take the editor apart, and
 * the variables have no weight, so `.satrain-root { --satrain-accent: teal }` in the page wins.
 */
export function installStyles(node: Node): void {
  add(node, css, "first");
  // Without a network the parts that need the rest do not load either; the next editor asks again.
  loadLaterCss().then(
    (text) => add(node, text, "later"),
    () => undefined,
  );
}
