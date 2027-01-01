import { InputRule, type NodeType, nodeInputRule } from "../../kernel/index.ts";
import { lineRule } from "../../placement/shortcut.ts";

/** `$x$` → inline math, with the currency guard of EC-INP-04 (`$5 and $10` is untouched). */
export function inlineMathRule(type: NodeType): InputRule {
  const re = /(?:^|\s)\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$$/;
  return new InputRule({
    find: (text) => {
      const m = re.exec(text);
      const latex = m?.[1];
      if (!m || latex === undefined) return null;
      const lead = m[0].length - latex.length - 2;
      return { index: m.index + lead, text: `$${latex}$`, data: { latex } };
    },
    handler: ({ state, range, match }) => {
      state.tr.replaceWith(
        range.from,
        range.to,
        type.create({ latex: String(match.data?.["latex"] ?? "") }),
      );
    },
  });
}

/** `$$ ` at the start of a block → block equation. */
export const mathBlockRule = (type: NodeType): InputRule =>
  lineRule(nodeInputRule({ find: /^\$\$\s$/, type, getAttributes: { latex: "" } }));
