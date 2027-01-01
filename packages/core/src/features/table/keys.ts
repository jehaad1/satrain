import { type CommandProps, Selection } from "../../kernel/index.ts";
import { isInTable, selectedRect } from "../../kernel/tables.ts";

const inside = (props: CommandProps, role: string): number => {
  const { $from } = props.state.selection;
  for (let d = $from.depth; d >= 0; d--)
    if ($from.node(d).type.spec["tableRole"] === role) return d;
  return -1;
};

/**
 * Key-driven navigation. `Tab` in the last cell adds a row; `Shift-Tab` in the first cell
 * leaves the table backwards. List items inside a cell keep their own Tab (indent): we decline and the chain continues.
 */
export function tableKeyCommands(): Record<string, unknown> {
  const inList = (props: CommandProps): boolean => {
    const { $from } = props.state.selection;
    for (let d = $from.depth; d > 0; d--) {
      const name = $from.node(d).type.name;
      if (name === "listItem" || name === "taskItem") return true;
      if ($from.node(d).type.spec["tableRole"] === "cell") break;
    }
    return false;
  };
  return {
    tableTab: () => (props: CommandProps) => {
      if (inList(props) || inside(props, "table") < 0) return false;
      if (props.commands["goToNextCell"]?.()) return true;
      // The caret goes to the new row by name: a whole column that is selected grows with the table, and stays selected.
      if (!isInTable(props.state)) return false;
      const { tableStart, map } = selectedRect(props.state);
      return (
        props.commands["insertTableLines"]?.({
          tablePos: tableStart - 1,
          axis: "row",
          at: map.height,
          count: 1,
          caret: true,
        } as never) ?? false // as-ok: the kernel types commands by name only
      );
    },
    tableShiftTab: () => (props: CommandProps) => {
      if (inList(props)) return false;
      const depth = inside(props, "table");
      if (depth < 0) return false;
      if (props.commands["goToPreviousCell"]?.()) return true;
      const { $from } = props.state.selection;
      const before = Selection.findFrom(props.state.doc.resolve($from.before(depth)), -1, true);
      if (!before) return false;
      if (props.dispatch) props.dispatch(props.tr.setSelection(before).scrollIntoView());
      return true;
    },
  };
}
