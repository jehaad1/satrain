/** What a line is: in no code, the fence of some, or code whose own text begins at `from`. */
export type FenceLine =
  | { readonly kind: "text" | "fence" }
  | { readonly kind: "code"; readonly from: number; readonly isInItem: boolean };

/** A quote among the items a line stands in. An item is the width of its sign and the spaces behind it. */
const QUOTE = 0;
/** Items and quotes in each other: deeper than anyone writes. */
const DEEPEST = 100;
const RULE = /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/** Reads one line from the left, in columns: a tab goes on to the next multiple of four. */
function reader(line: string) {
  let at = 0;
  let column = 0;
  /** Columns of a tab that was only read in part. */
  let rest = 0;
  return {
    /** The first letter that nothing was read of. */
    unread: () => at + (rest > 0 ? 1 : 0),
    text: () => line.slice(at),
    isEmpty: () => line.slice(at).trim() === "",
    /** Columns of space from here to the next letter. */
    space(): number {
      let to = column + rest;
      for (let i = this.unread(); line[i] === " " || line[i] === "\t"; i++)
        to += line[i] === "\t" ? 4 - (to % 4) : 1;
      return to - column;
    },
    skipSpace(columns: number): void {
      for (let left = columns; left > 0; left--) {
        if (rest === 0 && line[at] === "\t") rest = 4 - (column % 4);
        if (rest === 0 || --rest === 0) at++;
        column++;
      }
    },
    skip(letters: number): void {
      at += letters;
      column += letters;
    },
  };
}

/**
 * Reads the lines of a text one after the other and says which of them are code. Follows the items and quotes a line
 * stands in as CommonMark does: a fence far to the right of them is a line of indented code, and code ends with them.
 */
export function readFences(): (line: string) => FenceLine {
  let around: number[] = [];
  let fence = "";
  return (line) => {
    const r = reader(line);
    let deep = 0;
    for (const width of around) {
      if (width === QUOTE) {
        const space = r.space();
        if (space > 3 || !r.text().trimStart().startsWith(">")) break;
        r.skipSpace(space);
        r.skip(1);
        if (r.space() > 0) r.skipSpace(1);
      } else if (!r.isEmpty()) {
        if (r.space() < width) break;
        r.skipSpace(width);
      }
      deep++;
    }
    if (fence !== "" && deep === around.length) {
      const [, run = ""] = (r.space() < 4 && /^\s*(`+|~+)\s*$/.exec(r.text())) || [];
      if (!run.startsWith(fence))
        return {
          kind: "code",
          from: r.unread(),
          isInItem: around.some((width) => width !== QUOTE),
        };
      fence = "";
      return { kind: "fence" };
    }
    fence = "";
    around = around.slice(0, deep);
    while (around.length < DEEPEST) {
      const space = r.space();
      const text = r.text().trimStart();
      if (space > 3 || text === "") break;
      if (text.startsWith(">")) {
        r.skipSpace(space);
        r.skip(1);
        if (r.space() > 0) r.skipSpace(1);
        around.push(QUOTE);
        continue;
      }
      const [sign] = RULE.test(text) ? [] : (/^(?:[-+*]|\d{1,9}[.)])(?=\s|$)/.exec(text) ?? []);
      if (!sign) {
        [, fence = ""] = /^(`{3,}(?=[^`]*$)|~{3,})/.exec(text) ?? [];
        break;
      }
      r.skipSpace(space);
      r.skip(sign.length);
      const behind = r.isEmpty() || r.space() > 4 ? 1 : r.space();
      if (!r.isEmpty()) r.skipSpace(behind);
      around.push(space + sign.length + behind);
    }
    return { kind: fence === "" ? "text" : "fence" };
  };
}
