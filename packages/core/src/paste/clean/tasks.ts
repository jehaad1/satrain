import { elementsOf } from "./dom.ts";

/** What may stand around the box at the beginning of an item. */
const AROUND = /^(LABEL|P|SPAN|DIV)$/;

/** The box an item begins with, or `null`: a box between words is a form, not a task. */
function boxOf(item: Element): Element | null {
  let at: Node | null = item.firstChild;
  while (at) {
    if (at.nodeType === 8 || (at.nodeType === 3 && (at.textContent ?? "").trim() === ""))
      at = at.nextSibling;
    else if (at.nodeType !== 1) return null;
    else {
      const el = at as Element; // as-ok: nodeType 1 is an element
      if (el.tagName === "INPUT")
        return el.getAttribute("type")?.toLowerCase() === "checkbox" ? el : null;
      if (!AROUND.test(el.tagName)) return null;
      at = el.firstChild;
    }
  }
  return null;
}

/** Words and lists that stand between the items of a list (browsers show them there) go into the item before them. */
function gatherItems(list: Element): Element[] {
  const items: Element[] = [];
  for (const node of Array.from(list.childNodes)) {
    if (node.nodeType === 1 && (node as Element).tagName === "LI") {
      items.push(node as Element); // as-ok: nodeType 1 is an element
      continue;
    }
    if (node.nodeType === 8 || (node.nodeType === 3 && !node.textContent?.trim())) continue;
    let item = items.at(-1);
    if (!item) {
      item = list.ownerDocument.createElement("li");
      list.insertBefore(item, node);
      items.push(item);
    }
    item.append(node);
  }
  return items;
}

/**
 * Lists of tasks as GitHub, GitLab and most Markdown programs write them: ordinary items that begin with a checkbox.
 * They become task lists of this editor. Items with and without a box in one list become lists of their own, in the
 * same order. A numbered list keeps its numbers, and the box as the sign "[x]".
 */
export function markTaskLists(root: Element): void {
  for (const list of elementsOf(root)) {
    if (!/^(UL|OL)$/.test(list.tagName) || list.getAttribute("data-type") === "taskList") continue;
    const own = Array.from(list.children).filter((el) => el.tagName === "LI");
    if (!own.some(boxOf)) continue;
    const items = gatherItems(list);
    const boxes = new Map(items.map((item) => [item, boxOf(item)]));
    let run: Element | null = null;
    for (const item of items) {
      const box = boxes.get(item) ?? null;
      const mark = box?.hasAttribute("checked") === true;
      if (list.tagName === "OL") {
        box?.replaceWith(mark ? "[x]" : "[ ]");
        continue;
      }
      const kind = box ? "taskList" : "";
      if (run?.getAttribute("data-type") !== kind) {
        run = list.ownerDocument.createElement("ul");
        run.setAttribute("data-type", kind);
        list.before(run);
      }
      if (box) {
        item.setAttribute("data-type", "taskItem");
        item.setAttribute("data-checked", String(mark));
        box.remove();
      }
      run.append(item);
    }
    if (list.tagName === "UL") list.remove();
  }
}
