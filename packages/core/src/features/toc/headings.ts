import type { ProseNode } from "../../kernel/index.ts";

/** One table-of-contents entry. */
export interface TocEntry {
  readonly level: number;
  readonly text: string;
  /** Block id of the heading (the anchor target). */
  readonly id: string | null;
}

/** Collect headings in document order (descends block structure only, never inline content). */
export function collectHeadings(doc: ProseNode, min = 1, max = 6): TocEntry[] {
  const out: TocEntry[] = [];
  doc.descendants((node) => {
    const { name } = node.type;
    const level = Number(node.attrs["level"]) || 1;
    // A toggle heading (Notion-style) appears at its level; its summary is the text. Closed state is ignored.
    const title =
      name === "heading"
        ? node
        : name === "toggle" && Number(node.attrs["level"]) >= 1
          ? node.firstChild
          : null;
    const text = title?.textContent.trim();
    if (text && level >= min && level <= max) {
      const id = node.attrs["id"];
      out.push({ level, text, id: typeof id === "string" ? id : null });
    }
    return !node.isTextblock && !node.isLeaf;
  });
  return out;
}

/**
 * What a toc lists. The page's own title is not part of its contents: a level 1 heading that opens the document and is
 * the only one is left out, unless the toc names the levels it wants.
 */
export function tocEntries(
  doc: ProseNode,
  attrs: Readonly<Record<string, unknown>>,
): readonly TocEntry[] {
  const { min, max } = tocRange(attrs);
  const entries = collectHeadings(doc, min, max);
  if (Number(attrs["minLevel"]) >= 1 || entries[0]?.level !== 1) return entries;
  const opens = doc.firstChild?.type.name === "heading" && doc.firstChild.attrs["level"] === 1;
  return opens && entries.filter((e) => e.level === 1).length === 1 ? entries.slice(1) : entries;
}

const names = (node: ProseNode): boolean => {
  if (node.type.name === "heading" || node.type.name === "toggle") return true;
  if (node.isTextblock || node.isLeaf) return false;
  let found = false;
  node.descendants((n) => {
    if (n.type.name === "heading" || n.type.name === "toggle") found = true;
    return !found && !n.isTextblock;
  });
  return found;
};

/** Did an edit touch a heading? Compares only the top-level blocks that differ, so typing in a paragraph costs nothing. */
export function headingsTouched(before: ProseNode, after: ProseNode): boolean {
  if (before.firstChild?.type !== after.firstChild?.type) return true; // the title may have become one, or stopped
  let start = 0;
  const least = Math.min(before.childCount, after.childCount);
  while (start < least && before.child(start) === after.child(start)) start++;
  let tail = 0;
  while (
    tail < least - start &&
    before.child(before.childCount - 1 - tail) === after.child(after.childCount - 1 - tail)
  )
    tail++;
  const any = (doc: ProseNode): boolean => {
    for (let i = start; i < doc.childCount - tail; i++) if (names(doc.child(i))) return true;
    return false;
  };
  return any(before) || any(after);
}

/** The inclusive level range of a toc node's attributes. */
export function tocRange(attrs: Readonly<Record<string, unknown>>): { min: number; max: number } {
  const min = Number(attrs["minLevel"]);
  const max = Number(attrs["maxLevel"]);
  return { min: min >= 1 && min <= 6 ? min : 1, max: max >= 1 && max <= 6 ? max : 6 };
}

/** Nested structure of entries: each item holds its sub-items (deeper levels). */
export interface TocNode {
  readonly entry: TocEntry;
  readonly children: TocNode[];
}

/** Arrange flat entries into a tree by level (a skipped level nests under the nearest shallower entry). */
export function nestHeadings(entries: readonly TocEntry[]): TocNode[] {
  const root: TocNode[] = [];
  const stack: { level: number; children: TocNode[] }[] = [{ level: 0, children: root }];
  for (const entry of entries) {
    while (stack.length > 1 && (stack[stack.length - 1]?.level ?? 0) >= entry.level) stack.pop();
    const node: TocNode = { entry, children: [] };
    stack[stack.length - 1]?.children.push(node);
    stack.push({ level: entry.level, children: node.children });
  }
  return root;
}

const esc = (s: string): string =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Static HTML for a toc (no DOM needed): `<ol><li><a href="#id">…</a><ol>…</ol></li></ol>`. */
export function tocHtml(entries: readonly TocEntry[]): string {
  const render = (nodes: readonly TocNode[]): string =>
    nodes.length === 0
      ? ""
      : `<ol>${nodes
          .map((n) => {
            const label = esc(n.entry.text);
            const link = n.entry.id
              ? `<a href="#${esc(n.entry.id)}">${label}</a>`
              : `<span>${label}</span>`;
            return `<li>${link}${render(n.children)}</li>`;
          })
          .join("")}</ol>`;
  return render(nestHeadings(entries));
}

/** Build the live list DOM inside `nav` (clicks are handled by the node view). */
export function fillToc(nav: HTMLElement, entries: readonly TocEntry[], emptyText: string): void {
  const doc = nav.ownerDocument;
  const build = (nodes: readonly TocNode[]): HTMLElement => {
    const ol = doc.createElement("ol");
    for (const n of nodes) {
      const li = doc.createElement("li");
      const a = doc.createElement(n.entry.id ? "a" : "span");
      a.textContent = n.entry.text;
      if (n.entry.id) {
        (a as HTMLAnchorElement).href = `#${n.entry.id}`;
        a.dataset["headingId"] = n.entry.id;
      }
      li.append(a);
      if (n.children.length > 0) li.append(build(n.children));
      ol.append(li);
    }
    return ol;
  };
  // Unchanged entries keep their elements: a link under the pointer or in the keyboard's focus stays.
  const key = JSON.stringify(entries);
  if (nav.dataset["entries"] === key) return;
  nav.dataset["entries"] = key;
  const tree = nestHeadings(entries);
  if (tree.length === 0) {
    const p = doc.createElement("p");
    p.className = "satrain-toc__empty";
    p.textContent = emptyText;
    nav.replaceChildren(p);
  } else nav.replaceChildren(build(tree));
}

/** Exported HTML with every empty `<nav class="satrain-toc">` filled (the node holds only its settings). */
export function fillTocs(doc: ProseNode, html: string): string {
  if (!html.includes("satrain-toc")) return html;
  const tocs: Record<string, unknown>[] = [];
  doc.descendants((node) => {
    if (node.type.name === "toc") tocs.push(node.attrs);
    return !node.isTextblock && !node.isLeaf;
  });
  let i = 0;
  return html.replace(
    /(<nav\b[^>]*class="satrain-toc"[^>]*>)<\/nav>/g,
    (_all, open: string) => `${open}${tocHtml(tocEntries(doc, tocs[i++] ?? {}))}</nav>`,
  );
}
