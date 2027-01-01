/**
 * What three people did at once, as `look-fuzz.test.ts` found it and with all that is not needed taken out: rounds (`|`),
 * and in each the changes that nobody else had seen yet: who, what, and `line:letter`. Then the page after it, lines
 * between `|` and what is bold in brackets. In each of them a letter was there twice, or a format or a whole line was gone.
 */
export const FOUND: readonly (readonly [string, string])[] = [
  [
    "ada bold 1:4-7; ada bold 2:7-8; bob move 2:8; cleo enter 2:7; cleo type 3:0",
    "abcdefgh|qrstuvw|0[x]|ijkl[mno]p",
  ],
  [
    "bob heading 1:5 | bob move 1:8; cleo join 1:7; cleo move 2:0; ada bold 1:1-6",
    "i[jklmn]op|abcdefgh|qrstuvwx",
  ],
  [
    "cleo type 1:4; cleo enter 0:0 | cleo join 2:2; ada bold 1:0-9; bob enter 2:8; bob move 3:0",
    "|abcdefgh[ijkl0mno]|[p]|qrstuvwx",
  ],
  [
    "cleo move 1:3; ada bold 1:0-15; bob type 1:3; bob enter 1:6",
    "[ijk0lm]|[nop]|abcdefgh|qrstuvwx",
  ],
  [
    "ada bold 0:2-6; ada bold 1:1-5; bob type 1:6; bob move 1:4; cleo enter 1:4",
    "i[jkl]0|[m]nop|ab[cdef]gh|qrstuvwx",
  ],
  [
    "ada bold 0:4-6; ada bold 1:4-7; bob type 1:6; bob move 1:8; cleo enter 1:5",
    "ijkl[m0]|[no]p|abcd[ef]gh|qrstuvwx",
  ],
  [
    "bob move 1:6; cleo enter 1:6; cleo heading 2:0; ada bold 1:6-8",
    "ijklmn|abcdefgh|[op]|qrstuvwx",
  ],
  [
    "cleo join 1:1; ada bold 2:2-7 | ada bold 0:9-11; ada bold 1:0-7; bob move 1:4; cleo type 1:3; cleo type 1:1",
    "[q0rs0tuvw]x|abcdefghi[jk]lmnop",
  ],
  [
    "cleo enter 1:6; bob move 1:4; bob enter 0:8 | cleo enter 1:1; ada bold 1:0-2; bob join 1:1; bob undo 1:0",
    "ijklmn[op]|abcdefgh|qrstuvwx",
  ],
  [
    "ada bold 1:7-8; cleo enter 0:5; cleo enter 2:7 | cleo join 3:1; cleo move 2:0 | cleo undo 3:0; ada plain 1:3-8; bob enter 1:7; bob enter 1:6",
    "abcde|fgh|ijklmn|o|p|qrstuvwx",
  ],
  [
    "bob heading 2:8; cleo enter 2:3; ada bold 0:6-8 | cleo move 3:4; ada plain 0:3-8; bob type 1:7 | bob join 1:8; bob enter 0:1; cleo heading 3:2; cleo undo 0:8 | cleo undo 1:2; ada bold 2:1-3",
    "a|bcdefghijklmno0p|q[rs]|tuvwx",
  ],
  [
    "bob join 2:0; bob enter 1:10 | bob undo 2:5; cleo enter 2:1; cleo move 2:1; ada bold 2:0-6",
    "abcdefgh|[s]|ijklmnopqr|[tuvwx]",
  ],
  [
    "bob move 1:6; bob undo 2:1; cleo enter 1:4; cleo enter 0:6 | ada bold 2:0-1; ada bold 2:1-2; bob type 2:2; bob move 1:6; cleo undo 0:2",
    "abcdef[gh]|mnop|0|ijkl|qrstuvwx",
  ],
  [
    "cleo move 2:3; ada bold 2:3-6; bob enter 2:4; bob type 3:2",
    "abcdefgh|qrs[t]|[uv]0wx|ijklmnop",
  ],
  [
    "ada bold 2:7-8; bob enter 0:3; cleo type 2:7; cleo move 2:0 | ada plain 2:5-8; cleo undo 2:9",
    "abc|defgh|ijklmnop|qrstuvw0x",
  ],
  [
    "bob enter 1:7; cleo enter 1:5; cleo move 2:1; ada bold 2:3-4 | cleo undo 3:7; ada bold 1:2-3",
    "abcdefgh|ijklm|no|[p]|qrs[t]uvwx",
  ],
  [
    "bob move 2:6; bob move 1:8; cleo enter 2:2; cleo enter 3:3 | ada bold 1:1-3; ada bold 2:0-3; bob move 1:3; bob move 2:0; cleo enter 2:2; cleo move 2:2",
    "a[bc]defgh|[u]|[st]|qr|vwx|ijklmnop",
  ],
  [
    "bob move 2:4 | ada bold 0:5-8; ada bold 1:5-7; bob undo 2:7; cleo heading 1:4; cleo enter 1:6",
    "abcde[fgh]|qrstu[v]|[w]x|ijklmnop",
  ],
  [
    "bob type 2:7; cleo move 2:3 | cleo undo 1:8; ada bold 1:2-9; bob undo 2:7; bob type 1:6",
    "abcdefgh|ijklmnop|qr[stuv0wx]",
  ],
];
