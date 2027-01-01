import type { CommandProps, ProseNode } from "../kernel/index.ts";
import { isLine } from "./join.ts";

type Attrs = Readonly<Record<string, unknown>>;

/**
 * The selected lines become blocks of the kind `name`, or `off` again when all of them are that already. The engine's own
 * command takes the words under a picture for a line too, and only its words would be left: here pictures, videos, files
 * and embeds among the lines stay what they are (EC-MED-59). `false`: there is no line.
 *
 * @internal
 */
export const setLines =
  (name: string, attrs?: Attrs, off?: string) =>
  ({ tr, state, commands }: CommandProps): boolean => {
    const lines: { readonly pos: number; readonly node: ProseNode }[] = [];
    let others = false;
    tr.doc.nodesBetween(tr.selection.from, tr.selection.to, (node, pos) => {
      if (isLine(node)) lines.push({ pos, node });
      else if (node.isTextblock || (node.isBlock && node.isAtom)) others = true;
      return !node.isTextblock;
    });
    if (!others) return off ? commands.toggleNode(name, off, attrs) : commands.setNode(name, attrs);
    const isAll = lines.every(
      ({ node }) =>
        node.type.name === name &&
        Object.entries(attrs ?? {}).every(([key, value]) => node.attrs[key] === value),
    );
    const type = state.schema.nodes[off && isAll ? off : name];
    if (!type || lines.length === 0) return false;
    for (const { pos, node } of lines) {
      const known = Object.entries(node.attrs).filter(([key]) => key in (type.spec.attrs ?? {}));
      const own = { ...Object.fromEntries(known), ...(type.name === name ? attrs : {}) };
      tr.setBlockType(pos + 1, pos + 1, type, own);
    }
    return true;
  };
