/** The rows of an equation, a line of text each: the stylesheet makes a room as high as these lines (`math.css`). */
export const rowsOf = (latex: string): string => latex.split("\\\\").fill("|").join("\n");
