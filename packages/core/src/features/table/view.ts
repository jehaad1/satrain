import type { ProseNode } from "../../kernel/index.ts";

/** A column nobody has sized is at least this wide (px); more columns than fit make the table scroll sideways. */
export const AUTO_COLUMN = 96;

/**
 * How wide the table and its columns are, as inline styles. With every column sized the table is exactly their sum.
 * Otherwise it fills the page, the columns without a width share what is left in equal parts, and none of them gets
 * narrower than a few words.
 */
export function tableColumns(table: ProseNode): { style: string; columns: string[] } {
  const columns: string[] = [];
  let total = 0;
  let sized = true;
  table.firstChild?.forEach((cell) => {
    const widths = cell.attrs["colwidth"] as readonly number[] | null; // as-ok: sanitized numeric array
    for (let i = 0; i < (Number(cell.attrs["colspan"]) || 1); i++) {
      const width = Number(widths?.[i]);
      if (!width) sized = false;
      total += width || AUTO_COLUMN;
      columns.push(width ? `width: ${width}px` : "");
    }
  });
  return { style: sized ? `width: ${total}px` : `min-width: max(100%, ${total}px)`, columns };
}

/** The table on the page: a scroller around it, and a `<colgroup>` with the widths. */
export class SatrainTableView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly table: HTMLTableElement;
  private readonly colgroup: HTMLElement;
  private node: ProseNode;

  constructor(node: ProseNode, attributes: Readonly<Record<string, unknown>>) {
    const doc = globalThis.document; // a node view only exists where there is a page
    this.node = node;
    this.dom = doc.createElement("div");
    this.dom.className = "tableWrapper";
    this.table = this.dom.appendChild(doc.createElement("table"));
    for (const [name, value] of Object.entries(attributes))
      if (value !== undefined && value !== null) this.table.setAttribute(name, String(value));
    this.colgroup = this.table.appendChild(doc.createElement("colgroup"));
    this.contentDOM = this.table.appendChild(doc.createElement("tbody"));
    this.fit();
  }

  update(node: ProseNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.fit();
    return true;
  }

  /** The widths are written here (and by the resize preview): never something a person typed. */
  ignoreMutation(record: { readonly type: string; readonly target: Node }): boolean {
    return record.type !== "selection" && !this.contentDOM.contains(record.target);
  }

  private fit(): void {
    const { style, columns } = tableColumns(this.node);
    if (this.table.style.cssText !== style) this.table.style.cssText = style;
    while (this.colgroup.childElementCount > columns.length) this.colgroup.lastChild?.remove();
    columns.forEach((css, i) => {
      const col = (this.colgroup.children[i] ??
        this.colgroup.appendChild(this.dom.ownerDocument.createElement("col"))) as HTMLElement; // as-ok: a `<col>`
      if (col.style.cssText !== css) col.style.cssText = css;
    });
  }
}
