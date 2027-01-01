import { changedRanges, nodesAround } from "../../internal/changed-ranges.ts";
import {
  Decoration,
  DecorationSet,
  Plugin,
  PluginKey,
  type ProseNode,
} from "../../kernel/index.ts";

/** Plugin key (state: the `scope` decorations of every table header cell). */
export const tableScopeKey: PluginKey<DecorationSet> = new PluginKey("satrainTableScope");

const isTable = (node: ProseNode): boolean => node.type.spec["tableRole"] === "table";
const isHeader = (node: ProseNode): boolean => node.type.spec["tableRole"] === "header_cell";

/**
 * `scope` of every header cell of one table: `col` when its whole row is headers (a header row), `row` otherwise (a
 * header column). Screen readers use it to announce "column header" / "row header" for the cells it labels.
 */
function scopesOf(table: ProseNode, tablePos: number): Decoration[] {
  const out: Decoration[] = [];
  table.forEach((row, rowOffset) => {
    let all = row.childCount > 0;
    row.forEach((cell) => {
      if (!isHeader(cell)) all = false;
    });
    const rowStart = tablePos + 1 + rowOffset + 1;
    row.forEach((cell, cellOffset) => {
      if (!isHeader(cell)) return;
      const at = rowStart + cellOffset;
      out.push(Decoration.node(at, at + cell.nodeSize, { scope: all ? "col" : "row" }));
    });
  });
  return out;
}

/**
 * Adds `scope` to table header cells through decorations (the document stays free of derived attributes). Built once
 * at load; per transaction only the tables the changed ranges touch are recomputed, everything else is mapped.
 */
export function tableScopePlugin(): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: tableScopeKey,
    state: {
      init: (_config, state) => {
        const decos: Decoration[] = [];
        state.doc.descendants((node, pos) => {
          if (!isTable(node)) return true;
          decos.push(...scopesOf(node, pos));
          return false;
        });
        return DecorationSet.create(state.doc, decos);
      },
      apply(tr, value) {
        if (!tr.docChanged) return value;
        let set = value.map(tr.mapping, tr.doc);
        for (const [from, to] of changedRanges(tr))
          nodesAround(tr.doc, from, to, (node, pos) => {
            if (!isTable(node)) return true;
            set = set.remove(set.find(pos, pos + node.nodeSize)).add(tr.doc, scopesOf(node, pos));
            return false;
          });
        return set;
      },
    },
    props: { decorations: (state) => tableScopeKey.getState(state) ?? null },
  });
}
