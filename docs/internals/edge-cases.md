# Edge cases

Situations that break editors, and what this one should do. A test that covers a row has the id of the row in its name, for example `EC-TBL-01`. `npm run lint:scripts` counts the rows that a test names, and the number may not go down.

Some rows have no automated test yet. Read those as a requirement and not as a promise. Rows marked **M** need a person with a real device or a screen reader.

The last column says which kind of test fits: **U** unit, **P** property or fuzz, **E** and **A** end to end in a browser, **V** pictures, **B** benchmark, **M** by hand, **L** a local check.

To add a case, add a row and a failing test first.

## 1. Selection & caret

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-SEL-01 | Caret before/after an atom block at doc start/end (image, divider, table, database) | Gap cursor appears; typing creates a paragraph at that gap; arrow keys enter/leave | E |
| EC-SEL-02 | `Enter` while an atom block is selected | Media with caption → focus caption; math → open editor; embed/bookmark → edit URL; divider/TOC/page break → new empty paragraph below | E |
| EC-SEL-03 | `Backspace`/`Delete` with atom selected | First press selects (outline), second deletes; never deletes silently while caret is merely adjacent | E |
| EC-SEL-04 | `Backspace` at start of a paragraph after an atom | Selects the atom and deletes nothing | E |
| EC-SEL-05 | `Ctrl+End` / `Ctrl+Home` in a huge doc | Caret lands at the true end/start; typing goes into the last/first block | E,B |
| EC-SEL-06 | `Mod-a` once / twice / thrice | 1: current block text · 2: all text in container · 3: whole document (block range) | E |
| EC-SEL-07 | Triple-click paragraph | Selects the block's text only (not the next block) | E |
| EC-SEL-08 | Shift+click across blocks / columns / table cells | Text range or CellSelection per context; never a selection that splits a table row: a text range from cell to cell takes the cells, one with one end outside takes the whole table | E |
| EC-SEL-09 | Selection anchored in a block that remote/AI deletes | Selection maps to nearest valid position; bubble menu closes | U,E |
| EC-SEL-10 | Selection spanning a closed toggle | Includes hidden content in operations; visual selection shows toggle outline; copy includes content | E |
| EC-SEL-11 | Block selection (handle click) then typing a character | Selection collapses into the block (start): no data loss; `Esc` clears; outside click clears | E |
| EC-SEL-12 | Multi-block selection + Delete/Backspace/Cut | Deletes all selected blocks as ONE undo step; caret lands in the block after (or before if last), and inside the nearest text when that block has none of its own | U,E |
| EC-SEL-13 | Selection inside nested list/column then `Mod-Shift-↑` | Moves the *innermost* block; at the edge of a container it goes on outside it (the rules of a drag, EC-DND-22) | E |
| EC-SEL-14 | Caret in an empty cell + arrow keys | Moves cell-to-cell at edges, leaves the table at first/last cell edges | E |
| EC-SEL-15 | Selection preserved when focus moves into toolbar/popover | Highlight stays visible (custom decoration); formatting applies to original range | E |
| EC-SEL-16 | Selection across an inline atom (emoji/mention/date/math) | Treated as one unit; delete removes whole atom; copy preserves node | U,E |
| EC-SEL-17 | Mixed-direction selection | Selection rectangles correct (they cover exactly the selected glyphs, inside the page); Shift+Arrow is the browser's: one character per press in the block's reading direction (Right in a left-to-right block, Left in a right-to-left one), also across a run of the other script; Chromium extends logically, not visually (`tests/e2e/selection-mixed.spec.ts`) | E,V |
| EC-SEL-18 | Programmatic `focus("end")` before editor ready / after destroy | Queued until ready / no-op with no throw | U |
| EC-SEL-19 | Selection when `documentKey` changes | Reset to start of new doc (or `autofocus` rule); no stale positions | U |
| EC-SEL-20 | Caret visibility behind sticky host header / mobile toolbar | `scrollMargin` (top/bottom) honored; caret never hidden | E,M |
| EC-SEL-21 | A key pressed right after the browser moved the caret (End, a click), before `selectionchange` arrives | The key acts where the caret is seen: End then Enter opens a line after the text, and a key within 20 ms of the focus is not undone (`nativeCaretEvents`); on a slow page a double click that gives the focus keeps its word |
| EC-SEL-24 | Blocks selected (or just dropped), then the page repaints, the window is left and comes back | They stay selected as blocks: one tint, no text selection and no selection toolbar on top | E |
| EC-SEL-30 | A block is selected on an iPhone, which draws round handles and its own tint on every selection | One even tint, no handles. Without the selection the caret has its color again, and a field inside the block keeps its caret | E |
| EC-SEL-29 | A block is selected (`Esc`, a keyboard beside a touch screen) and a finger taps in it | The caret stands where the finger was and the next words go there | E |
| EC-SEL-33 | A formula is tapped or clicked, changed, and finished with "Done", `Enter` or `Escape` | The caret stands right behind the formula and the next words go there, wherever it was before (after a first tap it was at the start of the text, out of sight) | E |
| EC-SEL-34 | The focus comes back to the text (a comment put away with `Esc`, a panel closed) while the page is busy | The words that were selected still are: the browser's own caret at the start of the text is never taken for a choice | E,U |
| EC-SEL-31 | Several blocks are selected, one of them a callout, a code block or a block with a color | One even tint, inside and in the ring around it. A block with a color of its own keeps that color, a frame like that of a picture marks it | E |
| EC-SEL-25 | Blocks of any kind selected together (tables with a header, callouts, code, items close to each other) | Each is tinted whole, a table over the color of its header; one with a color of its own (callout, code, a tinted block) keeps it and is framed like a picture, seen clearly in light and dark; no darker stripe where two meet | E |
| EC-SEL-40 | A picture, a line across the page or another whole block is selected and something is typed or composed | Nothing is replaced: a picture takes the words as its caption, under any other block they start a new line | E |
| EC-SEL-41 | `Esc` with the caret in a callout or a quote of one line, or in the empty body of a toggle | The box itself is selected. In a callout with more lines the line is marked by a thin bar beside it, never by a box in the box | U,E |
| EC-SEL-42 | Text is selected across equations | One even tint over each whole equation, the color of the selected words around it | E |
| EC-SEL-50 | `Mod-A` until all of a long page is selected, or the selection is grown to it | The page stays where it is, with a mouse and on a phone | E |
| EC-SEL-51 | Shift with the arrows, from any line over dividers, equations, lists, quotes, boxes, toggles, columns, tables and code | Each press goes on, to the last line of the page and back to where it began; never into a closed toggle. A table that is entered from outside is taken whole. Left and right go the way the line reads | E |
| EC-SEL-52 | A selection goes from a code block on into the next line, with keys or the mouse | No word of the page changes; the tools of the code stay with the code | E |
| EC-SEL-53 | A title, lists, a table and code are selected together | The bar over them names no kind: it says "Turn into", with nothing ticked, and a choice from it holds for all. Lines of one kind are named, wherever they stand | U + E |
| EC-SEL-54 | A long selection in Safari, over lists, columns, equations and code | Only the words are tinted, once, as in every other browser: no bands across the page and no holes in them. No line moves for it and typing costs the same | E |
| EC-SEL-55 | A press in the air between two lines (items, tasks, paragraphs), anywhere across, with the mouse or a finger | The caret goes into the nearer line, at the place across from the pointer; in every browser alike | E |
| EC-SEL-56 | Shift with the left and right arrows in a line that reads right to left, over several blocks, in Firefox | Firefox selects in the order of the text in every page: the selection goes on in the next line that way and never turns back at the end of a block | E |

## 2. Typing, input rules & IME

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-INP-01 | Markdown rule fires (`# `) then `Backspace` | Reverts to the typed text (undo of rule), not delete a char | U,E |
| EC-INP-02 | `---` / `` ``` `` inside a code block, inline code, math, or link | Rule does **not** fire | U |
| EC-INP-03 | `**bold**` typed with existing bold around | Toggle semantics correct; no nested duplicate marks | U |
| EC-INP-04 | `$5 and $10` | No inline-math conversion (currency guard); `$x$` converts; `$ x$` / `$x $` don't | U |
| EC-INP-05 | `~~strike~~` vs `~sub~` vs `~/path/~` | `~~` → strike; single `~` → subscript only when enabled and not a path-like token | U |
| EC-INP-06 | `_snake_case_word` / `2*3*4` | No italic mid-word for `_`; `*` between digits not italic | U |
| EC-INP-07 | `1.` list rule on text like `2024.` or `1.5 million` | Only fires at block start with `N. ` followed by space; `1.5` never | U |
| EC-INP-08 | IME composition (Chinese/Japanese/Korean pinyin, Arabic/Persian keyboards) | No rule/trigger/typography fires mid-composition; rules evaluated on `compositionend`; no cursor jump | E,M |
| EC-INP-09 | Slash/mention/emoji trigger typed during composition | Ignored until composition ends; menu opens only if trigger still valid | E |
| EC-INP-10 | Autocorrect/predictive text replaces a word (iOS/Android) | Transactions stay consistent; suggestions don't break marks/links; no duplicate text | M |
| EC-INP-11 | Android Gboard: `Enter` inside React NodeView content (callout, table cell, caption) | Handled via `handleMobileEnter`-style fix; one paragraph split, caret in new block | M,E |
| EC-INP-12 | Typing at link end / before link start / inside link | End: leaves link; inside: extends; start: outside (non-inclusive) | U |
| EC-INP-13 | Typing at the boundary of code/comment/bold marks | Per mark inclusivity table (`schema.md §5`); stored marks respected | U |
| EC-INP-14 | `Shift+Enter` in heading/list/table cell/code block | Hard break (not in code: literal newline); heading keeps hard break | U |
| EC-INP-15 | `Enter` at start/middle/end of a heading | Start: inserts an empty **paragraph above** and keeps the caret in the heading · End: new **paragraph below** · Middle: first half stays a heading, second half becomes a paragraph (setting `headingSplit:"paragraph"\|"same"`) | U |
| EC-INP-16 | Very fast typing (1k chars/s via test driver) / key-repeat | No dropped characters; p95 budget respected | E,B |
| EC-INP-17 | Dictation / voice input inserts large chunk | Single transaction; rules not retro-fired on dictated text | M |
| EC-INP-18 | Emoji keyboard / ZWJ sequences / skin tones / flags | Grapheme clusters never split by Backspace/selection; counts use `Intl.Segmenter` | U,E |
| EC-INP-19 | Typography: `"` in English vs French vs Arabic text | Locale rule-set: «…» fr, “…” en, none-replace in unsupported locale; never English quotes inside Arabic | U |
| EC-INP-20 | Typing `/` at the end of a URL (`a/b`) or mid-word | No slash menu (needs start/whitespace) | U |
| EC-INP-21 | `Tab` key in each context | By context (list sink · table cell · code indent · paragraph indent · else focus-next); `Esc` then `Tab` escapes | E |
| EC-INP-22 | Hardware-keyboard shortcuts on non-Latin layouts (Arabic/Russian keyboard) | Shortcuts match by **physical key code** fallback (`KeyB`) when layout lacks the Latin letter | E |
| EC-INP-23 | `Mod-z` on IME composition | Does not undo mid-composition | M |
| EC-INP-24 | `beforeinput` `historyUndo/historyRedo` (iOS toolbar/shake, Android) | Mapped to editor undo/redo | M |
| EC-INP-25 | Spellcheck underline vs our decorations | Decorations don't remove native spellcheck; `spellcheck` follows block `lang` | E |
| EC-INP-26 | `:name:` or `insertEmoji` before the emoji catalog chunk has loaded | An opening `:` fetches the catalog; `insertEmoji` with a well-formed name inserts when it arrives; an unknown name stays text | U |
| EC-INP-27 | Slow first visit: `/bull` and Enter before the code of the menu has arrived (also `@`, `:`) | Enter and Tab wait and are pressed again once the menu can answer; the typed text never stays behind | E |
| EC-INP-28 | A Markdown shortcut (`# `, `> `, ` ``` `, `---`, `1. `, `[] `, …) typed at the start of a list item | The same as that choice in the `/` menu: the line leaves the list, or changes its own kind of item, and keeps its id, color, alignment and direction. The mark of its own kind of list stays as typed | U |
| EC-INP-29 | `- `, `1. ` or `[] ` on a line between two lists | The line joins the list of its kind above and below. A number that does not go on the list above starts a new one with that number | U |
| EC-INP-30 | A letter, Backspace or Enter while a menu, a panel or a button has the focus (Safari types into the last selection of the page) | Nothing in the page changes | E |
| EC-INP-31 | Enter in the middle of a line | The words that move to the new line are never faint: only what is new to the eye fades in | E |
| EC-INP-32 | `@` and the first letters of Today or Tomorrow, in English and Arabic | The day stays on offer until its name is whole, and Enter takes it | E |
| EC-INP-33 | `2 * 3 * 4`, a star or underscore with a space beside it | Stays as typed; only marks that touch the words on both sides become bold or italic | U |
| EC-INP-34 | Enter behind ```` ``` ```` or ```` ```ts ```` | Opens the code block, with the language when it is known | U |

## 3. Lists

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-LST-01 | `Enter` on empty list item (top-level / nested / last) | Top-level: exits list to paragraph. Nested: lifts one level. Matches TipTap list-kit semantics | U,E |
| EC-LST-02 | `Backspace` at start of item (first / middle / nested / with children) | First: lifts to paragraph; middle: joins into previous item; nested: lifts; children re-parent sensibly (no orphan loss) | U |
| EC-LST-03 | `Tab` beyond `maxDepth` (8) | No-op with a11y announcement "Maximum nesting reached" | U |
| EC-LST-04 | Convert bullet↔ordered↔task for a selection spanning several items & nested levels | All selected items convert; unselected siblings keep type (the list splits around them, numbers go on, touching lists of one kind join), ids and colors stay; the same kind again turns the items into text | U |
| EC-LST-05 | Ordered list `start=5`; delete first item | Numbering continues from `start` semantics documented; `restart numbering` command | U |
| EC-LST-06 | Paste list from Docs/Word with `aria-level` flat structure | Rebuilt as nested lists (cleaner rule) | U |
| EC-LST-07 | List items containing code block / image / table / toggle | Allowed (`block*` after first paragraph); indent/outdent keep structure; drag moves whole item | E |
| EC-LST-08 | Task item checkbox: click, keyboard (`Mod-Enter`/`Space` on checkbox), read-only `checkOnly` | Toggles `checked`; one undo step; announces state; works in `checkOnly` mode without allowing edits | E |
| EC-LST-09 | Completed-task styling in RTL & dark | The words step back by color alone (no strike) and stay readable, 6.5:1 | V |
| EC-LST-10 | List inside callout/toggle/quote/table cell/column | Works; `Backspace` at start lifts out of list before unwrapping container | E |
| EC-LST-11 | Markers in RTL & Arabic-Indic numerals | Markers at inline-start; `numerals:"arab"` uses `@counter-style` without rewriting text | V |
| EC-LST-12 | 10k-item list | Within L-tier budget; `Tab` on item O(1)-ish (no whole-list re-render) | B |
| EC-LST-13 | Tick a task box when the editor refuses the change (locked block, mode, filter) | The box goes back to what the document says: never a ticked box beside plain text, never struck text beside an empty box | U |
| EC-LST-14 | `Enter` over a selection that starts in a list item and ends in another block | The selection is deleted and what is left splits into two items (one undo step); a new task is not done; never an exception (the split used to run where the deletion had removed the item) | U |
| EC-LST-19 | A block is added from `+` of a phone while the caret is in a list, or an item is inserted by id next to an item | An item goes into the list; anything else ends the list there and the rest goes on as a list; the new block is on the screen | U,E |
| EC-LST-20 | An item in a table cell that holds something a cell may not hold (a toggle), and the list is turned off | It stays an item, nothing is lost and nothing throws | U |
| EC-LST-21 | Words are selected from a line above into an item with sub-items, and deleted or typed over | No empty item (with its tick) is left to hold the sub-items: they stand where it stood, or go under the item the selection began in. One undo brings all back | U |
| EC-LST-15 | Any block chosen in an empty item (first, middle, last, only; bulleted, numbered, task; nested) | The block takes the place of the item; the list goes on below it with the next number; in a nested list it stays under the parent item; no empty item is left; one undo step | U |
| EC-LST-16 | An item with text turned into a heading, text, a quote, code or a toggle; several at once; an item inside a quote | It leaves its own list only and keeps its words; its sub-items go on in the list below. Taking the quote off a list keeps the items | U |
| EC-LST-17 | A block inserted with the caret in an item with text | A table, a callout, code or a picture goes under the text and belongs to the item, also under a later line of it; a divider, columns, contents or a page break part the list right after the item. Columns never go into a column | U |
| EC-LST-18 | A task under a bullet (or any item under an item of another kind): Shift-Tab, Backspace at its start, Enter when it is empty; then Tab | One level up and still a task with its tick, between the two halves of the outer list; what stood below it goes along. Tab puts it back | U |

## 4. Containers: toggle, callout, quote, columns, divider

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-CON-01 | Toggle: `Enter` in summary | Opens and moves caret into body (creating first paragraph if empty) | E |
| EC-CON-02 | Toggle: `Backspace` on empty summary with empty body | Converts to paragraph; with body content (also only a picture or a divider): lifts content out after summary. The line keeps the id, the color and the direction of the toggle | U |
| EC-CON-03 | Closed toggle + caret navigation (`↓` from summary) | Skips hidden content, lands on next visible block; `→`(LTR)/`←`(RTL) at the end of the summary does not open it | E |
| EC-CON-04 | Find/anchor/comment/AI action targets a block inside a closed toggle | Ancestors auto-open (view state), restored on close if opened by system | E |
| EC-CON-05 | Toggle open state per viewer vs persisted | Default per-viewer (not in doc, no undo steps, no collab churn); `persist:true` stores `open` | U |
| EC-CON-06 | Toggle heading appears in outline/TOC | Included at its `level`; closed state ignored | U |
| EC-CON-07 | Callout: `Enter` on empty last paragraph | Exits the callout (new paragraph after); `Backspace` at start of first paragraph unwraps one level | U,E |
| EC-CON-08 | Callout nested depth | Max nest depth (container depth ≤ 3 default); deeper paste flattened + issue | U |
| EC-CON-09 | Empty callout / empty quote / empty toggle body | Each container always keeps ≥ 1 paragraph (schema `block+`/normalizer); placeholder visible | U |
| EC-CON-10 | Blockquote variants & `cite` | Round-trip HTML/JSON; markdown: `>` + `— cite` line (documented loss of variant) | U |
| EC-CON-11 | Columns: the line between two is moved below the smallest width or beyond the neighbor | It stops there; the widths of the others stay; the arrow keys do the same; a double press makes the two even | U,E |
| EC-CON-12 | Columns on narrow container | They wrap by their own width, and stack when two do not fit beside each other; source order preserved; no line to drag while stacked | E,V |
| EC-CON-13 | Delete the second-to-last column, by its menu, by keys or by taking its last block away | Remaining column unwraps into plain blocks (single column is invalid); one undo step | U |
| EC-CON-14 | Drop a block into an existing column / between columns / into itself | Valid targets only; dropping into itself/descendants disallowed (indicator hidden) | E |
| EC-CON-15 | Divider variants, selection, `Backspace` | Atom rules (EC-SEL-03); variant persists | U |
| EC-CON-16 | Page break in read-only/print | `break-after: page`; hidden in non-document layouts but preserved in JSON | E,V |
| EC-CON-17 | A layout with 2 to 5 columns: add one between two others, take one away, make them equal again | The others share the room in the same proportion; what a removed column held goes to its neighbor; the last two columns become plain blocks when one goes; one undo step | U |
| EC-CON-18 | The line between two columns is moved by hand, by finger or with the arrow keys, in both directions of writing | Only the two columns beside the line change, never below their smallest width; the page is drawn while it moves and written once at the end; `Esc` puts it back | U |
| EC-CON-19 | A column is made wider or narrower by the menu, without a hand on the line | The same limits hold; what cannot go further is not offered | U |

## 5. Tables

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-TBL-01 | Column resize in RTL | Dragging the border resizes the correct column in the correct direction; same API as LTR | E |
| EC-TBL-02 | Resize with colspan cells / min width / table `fit` layout | Respects spans; min 48 px; `fit` redistributes proportionally; no table overflow beyond container unless `fixed` | E |
| EC-TBL-03 | Insert row/col before/after in merged regions | Spans expand/duplicate per prosemirror-tables semantics; no corrupt table (`fixTables` runs) | U |
| EC-TBL-04 | Delete last remaining row/column | Deletes the table (with undo); never leaves a 0-row table | U |
| EC-TBL-05 | Merge/split cells containing blocks (lists, images) | Content concatenated in order; split restores empty cells; undo exact | U |
| EC-TBL-06 | Tables inside table cells | **Disallowed by schema** (cell content excludes `table`); paste flattens inner table into text/rows with message | U |
| EC-TBL-07 | `Tab` in last cell | Adds a row (if enabled) and focuses its first cell; `Shift-Tab` in first cell leaves table backwards | E |
| EC-TBL-08 | Paste from Sheets/Excel/Docs/Notion/HTML tables (with colspan/rowspan/`data-sheets-*`) | Faithful structure; numbers stay text, and a column of nothing but numbers that says no alignment lines up at its end; TSV text detection offers "Insert as table" | U,E |
| EC-TBL-09 | Paste a table into a cell / into selection of cells | Into CellSelection: fill cells from top-left; into a cell: inline text of first rows + notification; never nested table | U |
| EC-TBL-10 | Row/column drag-reorder with merged cells | Only allowed when move doesn't split spans (prosemirror-tables `moveTableRow/Column` rules); otherwise the drop is refused | E |
| EC-TBL-11 | Header row/column toggle with merged cells | Header cells converted consistently; spans preserved | U |
| EC-TBL-12 | Cell background tokens in dark mode | Token resolves to dark variants; custom hex shown as-is with auto text contrast hint | V |
| EC-TBL-13 | Huge table (5,000 cells) / paste of 20k cells | Limit message; chunked insertion for ≤ limit; scroll perf within budget | B |
| EC-TBL-14 | Table in columns / toggle (closed) / callout / list item | Allowed in all containers except cells; horizontal scroll wrapper per table; closed toggle hides it (no layout cost) | E |
| EC-TBL-15 | Sticky header + horizontal scroll + RTL | The header row stays at the top of what scrolls (below what `scroll-padding` names), also in a table that scrolls sideways, and leaves with the end of the table; its handles and hover go with it; the caret is never brought under it; browsers without view timelines show it at the top only; edge shadows mirrored | E,V |
| EC-TBL-16 | Print/PDF of wide tables | A table wider than the paper is printed whole, its columns narrower in proportion; `break-inside: avoid` rows, repeated header row; a heading stays with its table | E,V |
| EC-TBL-17 | Concurrent structural edits (collab): A adds column while B edits cell | Converges (fuzz); `fixTables` repairs; no lost cell content | P |
| EC-TBL-18 | Copy a CellSelection → paste in another app and back | HTML table + TSV `text/plain`; round-trips structure | E |
| EC-TBL-19 | Table markdown export: complex vs simple | Simple → GFM; complex → HTML fallback; documented loss matrix test | U |
| EC-TBL-20 | Keyboard-only table operations | Insert/delete/move via shortcuts & menu; resize via keyboard (`Alt+←/→`: right is wider, in both directions of writing, as for every key that changes a size) | E |
| EC-TBL-21 | Row/column operations by index (grips, "+" handles, keyboard) share one command path | `selectTableLine` / `moveTableLine` / `insertTableLines` / `trimTableLines` + `moveRowUp/Down`, `moveColumnBefore/After`: each exactly ONE undo step; bad index/position returns `false`; counts clamp at 50; trim removes only EMPTY trailing lines and never the last line | U |
| EC-TBL-22 | Row and column grips (hover/selection), drag to reorder, RTL mirrored | Grip per row (inline start) and column (above) aligned to the measured grid; only those of the row and column under the pointer show; a drag past 4 px shows a copy of the line and reorders in one undo step, `Esc` cancels without leaving the block; table tools stay out of the grips' way; axe clean light/dark/en/ar | E |
| EC-TBL-23 | Cell colors: grip menu swatches, the handle of the caret's cell, the toolbar of selected cells, header column toggle, delete line | Color applies to every selected cell (rich text intact); toolbar stays while the color menu holds focus; focus returns to the cell | E |
| EC-TBL-24 | "+" handles at the end of each axis: click adds one, drag outward adds N (live ghost), drag back removes only empty lines | One drag = one transaction/undo step; announced via the live region; `table.trimBlocked` when the line has content | E |
| EC-TBL-25 | Keyboard moves: `Mod-Alt-Shift-Arrow` moves the row/column holding the caret | Same command as the grip; selection follows the line | E |
| EC-TBL-26 | Merge/split cells and bold/italic/marks inside cells | Marks survive merge and split; toolbar merge/split enabled by the cell selection (keyboard: `Shift+Arrow` across a border) | E |
| EC-TBL-27 | The table UI is switchable per editor (`features.table.{grips,reorder,addHandles,colors}`) | With `grips:false, addHandles:false` no grip or handle is rendered; commands and keyboard still work | E |
| EC-TBL-28 | A line is added, moved or deleted beside the header row or column | The header is always the first line: a row added above it becomes the header, deleting it makes the next row the header; one undo step | U |
| EC-TBL-29 | A new row or column next to sized, aligned or colored neighbors | Same alignment and header kind as the neighbor; in a table where every column has a width, a new column gets the average width; the color is not copied | U |
| EC-TBL-30 | Insert or delete with several whole lines selected | As many lines as are selected; deleting all of them deletes the table; the caret goes to the line that took the place | U |
| EC-TBL-31 | Duplicate a line, clear cells, set all widths at once | One undo step each; clearing keeps the color, alignment and size of the cells and the selection | U |
| EC-TBL-32 | A column border is dragged, double-clicked or moved with `Alt+←/→` | Only that column changes, the others keep the width they have on screen; a guide line marks the border; the last column can grow past the page and stays in sight; double-click fits the column to its content; `Esc` restores; undo brings the full-width table back | E |
| EC-TBL-33 | A document, or a page still open, from an older version | Table nodes keep their names, content rules, attributes and defaults, so stored documents open unchanged and steps replay in both directions | U |
| EC-TBL-34 | A row or a column is moved in a table with merged cells | It moves or stays; nothing throws, every word is kept and the table is whole | U |
| EC-TBL-35 | A row is added or removed beside a merged cell that is several columns wide | The new row has a cell in every other column; a cell that begins in the removed row and reaches further down stays with its words | U |
| EC-TBL-36 | The caret is in a cell whose words stand at its end (numbers in an aligned column), in both directions | The handle of the cell stands on the free side of the words; with words from edge to edge it stays at the end | E |
| EC-TBL-37 | The page moves under a pointer that rests on a table (a picture arrives, a banner of the page opens), or the pointer goes on while the tools load | A pressed cell keeps its handles until the pointer goes on; with nothing pressed the handles are those of the line that is under the pointer now, and they act on the line they stand at | E |
| EC-TBL-38 | Several rows or columns at once | Shift and a press on a second handle selects the lines between; a handle of any of them drags all, its menu is about all, the keys move all; each is one undo step | U,E |
| EC-TBL-39 | `/` in a cell; code, a callout or a file as the last thing in a cell, a callout or a column | What a cell cannot hold (a table, a database, columns, a toggle, an embed) is not offered, a callout is; the hint of an empty line is one line, cut at its end; no empty band below what is last | E |
| EC-TBL-40 | A text range over several cells, whoever draws it (the handles of a phone, the mouse, Shift with arrows, Mod-A), also over merged cells | It becomes a selection of the cells. Backspace, Delete, typing, composing, cut and paste empty or fill those cells; no other cell changes, no row loses a cell, merged cells stay merged, one undo takes it back | U,E |
| EC-TBL-43 | A page becomes much shorter while the tools of a table are open (everything after a line is selected and deleted) | The tools go with the table; the editor goes on, and undo brings the table back | E |
| EC-TBL-44 | Shift with the arrows in a table | The cell on that side is selected too, also in a table from the right; at the edge of the table the selected cells stay selected | E |
| EC-TBL-45 | A word is typed or composed over several cells | All of them are emptied and the word stands in the first one as it is read, whichever way the range was drawn, in both directions; the emptying and the whole word are one undo step | U,E |
| EC-TBL-46 | Several cells by finger, where there is no Shift and a drag over the text scrolls | A drag from the handle of the caret's cell picks cells; two round knobs at the corners of any selected cells take their corner along while the other one stays; a wide table and the page follow at the edge; both directions | E |
| EC-TBL-47 | A thumb scrolls the page over a table: in the margin beside it, or from the handle of a row or a column that is in sight | The page scrolls, no row or column moves, nothing is selected and no menu opens; both directions | E |
| EC-TBL-48 | Any change around tables, also several in one step: cells deleted, copied, made wider, inside a list or a quote | No table is left with a hole or an overlap; a change that touches no table does not look at the whole page | P |
| EC-TBL-49 | A finger rests on the handle of a row or a column | The line lifts to say that it is held; then it is dragged, and one undo puts it back. Let go where it is, its menu opens, as after a tap; both directions | E |
| EC-TBL-50 | The pictures of "insert column before / after", "move column before / after" and "header column" in Arabic | They show the side where the column goes: before is on the right. The bar of a phone and the menu of a handle | E |
| EC-TBL-51 | Cells are chosen and the mouse is pressed on one of them to choose others (Firefox) | The new cells are chosen as in the other browsers; Firefox does not begin to drag the text of the old ones | U,E |
| EC-TBL-52 | Something scrolls while the pointer rests on a column border | The line on the border stays if the border did not move, and goes if it did | E |
| EC-TBL-53 | Words, or one copied cell, are pasted on one chosen cell that is merged or has a color | They fill the cell as it is: it stays merged, words leave its color, one undo takes it back | U, F |
| EC-TBL-54 | A whole row, column or table is selected, and somebody else adds a cell or a row to that table at that moment | The cells stay selected, and the change comes in: nothing throws while the rows are uneven | U, F |

## 6. Media & uploads

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-MED-01 | Drop 10 files at once at a specific position | One placeholder per file in drop order at that position (not at caret); concurrency limit 3; progress each; single undo step for the insertion batch. While the code of uploads is on its way the position follows every edit; files pasted at a caret go where it was then, and somebody who writes in another line by now keeps the caret there | E |
| EC-MED-02 | Paste screenshot from clipboard | Named `image.png`/timestamped; placeholder at caret; MIME validated by *content sniffing* (magic bytes) not only `type` | E |
| EC-MED-03 | Paste from Word/Docs containing embedded images (`file://`, blob, base64) | Base64/blob images uploaded through the pipeline; `file://` dropped with notice (inaccessible); never stores `data:` URLs by default | U,E |
| EC-MED-04 | Drop an image **URL** / drag image from another tab | Fetch-free: creates image node with that URL (policy-checked) unless `rehost:true` (hook uploads copy); beside the block under the pointer, also on a heading or inline code (only a code block takes the address as text) | E |
| EC-MED-05 | Unsupported type / zero-byte / over-limit | Rejected before upload; `upload:error{code:E_UPLOAD_REJECTED, reason}`; toast; no placeholder left | U |
| EC-MED-06 | File name edge cases (RTL/Arabic names, emoji, `..`, very long, no extension, duplicates) | Sanitized **for the storage key** only; display name preserved (NFC, bidi-isolated); extension derived from MIME if missing | U |
| EC-MED-07 | EXIF orientation / HEIC (iOS gives JPEG typically) / animated GIF/WebP / large dimensions | `beforeUpload` default: auto-orient (`createImageBitmap(imageOrientation:"from-image")`), keep animations (no re-encode), optional max-dimension downscale | U,M |
| EC-MED-08 | SVG upload | Allowed only as image via `<img>` (no inline); optional sanitizer hook; never executes scripts | U |
| EC-MED-09 | Network failure mid-upload / offline at start | The picture stays in sight and says it once, with Retry in the same place (a message only when it is out of sight); offline: it waits, says "Waiting for connection" on the picture, on the row of a file and in the tray, and goes on by itself on `online`, as does one that broke off without an answer of the store; the cross stops it for good; file kept in memory | U,E |
| EC-MED-10 | Pre-signed URL expired (403) | Auto re-sign **once** transparently; second failure → error state | U |
| EC-MED-11 | User deletes the placeholder / undoes insertion while uploading | Upload aborted; blob revoked; uploaded object GC'd by host policy; when the block comes back (undo, redo, cut and paste) its file goes up again by itself | U/E |
| EC-MED-12 | Redo after undo of a completed upload | Restores the node with its final `src` (no re-upload) | U |
| EC-MED-13 | Cut/paste or drag a block **while uploading** | `uploadId` travels with the node; manager updates the node wherever it now is | E |
| EC-MED-14 | Copy a placeholder / duplicate block while uploading | Copy strips `uploadId` & becomes an "interrupted" placeholder (never two nodes bound to one upload) | U |
| EC-MED-15 | Document autosaved while a placeholder exists; another session loads it | Placeholder with `uploadId` but no live upload ⇒ rendered as **Interrupted** (Retry = pick file again, Remove); never an infinite spinner | E |
| EC-MED-16 | Page closed / route change with uploads in flight | `beforeunload` guard + `useUnsavedGuard`; unmount aborts; `documentKey` change aborts & emits `upload:abort` | E |
| EC-MED-17 | A picture goes up, and comes back from its address | The file itself is seen from the first moment, paler with a line of progress when it takes a while; it stays behind the uploaded one until that is loaded and decoded; its place never changes. The text under it has its place in the first frame and does not move again. One with a caption, near the end of a page, can get another width, place or name, and the page stays where it is | E |
| EC-MED-18 | CDN eventual consistency (404 right after upload) | Retry load with backoff up to ~8 s before showing broken state. A picture that never loads keeps a calm box: a drawn mark, its alternative text or file name, one line ("This picture didn’t load") and "Try again"; the node is never removed. | U |
| EC-MED-19 | Private bucket: signed GET expiry while page open | `resolveUrl` refresh before expiry (TTL-aware) and on `error`; no broken-image flash | U |
| EC-MED-20 | Resize: Shift = free ratio; min/max; alignment `full`; resizing in RTL; touch pinch | Direction-aware; clamped 5–100 %; persisted as `%`; keyboard (`Alt+←/→`: right is wider, in both directions of writing); pinch on touch. The handles under a pointer follow the hand | E |
| EC-MED-21 | Alt text policy (`requireAlt`) | Prompt on insert; empty alt allowed only via "decorative" toggle; a11y lint warning in status bar | E |
| EC-MED-22 | Caption editing with IME; empty caption hidden/shown | Rich caption works with composition; an empty caption is there only while the caret is in it: "Caption" in the tools or the block menu opens it, so selecting moves nothing. Under a small picture its words go on past it (EC-MED-48) | E |
| EC-MED-23 | Video: autoplay policies, muted requirement, `playsinline` on iOS, poster, huge files | Autoplay only if muted+user setting; `playsinline`; preload `metadata`; no autoplay in read-only embeds by default | E,M |
| EC-MED-24 | Audio recorder / audio with unknown duration | Native controls; duration optional | E |
| EC-MED-25 | File block: size/name formatting in locale; download attr cross-origin | `Intl` byte units; `download` ignored cross-origin → open in new tab with `Content-Disposition` hint. While writing, a press selects the file; with Mod it opens in a new tab | U |
| EC-MED-26 | Upload into table cell / comment editor / callout / toggle | Same pipeline; placeholder sizes within cell; comment preset restricts kinds by config | E |
| EC-MED-27 | Many images (1k) in doc | `loading="lazy"`, reserved boxes, scroll budget; decode concurrency | B |
| EC-MED-28 | Duplicate upload of identical file (hash) | Optional client hash dedupe hook (`beforeUpload` may return existing URL) | U |
| EC-MED-29 | Upload in read-only/commentOnly mode | Disabled, no drop-zone highlight, no placeholder | E |
| EC-MED-30 | Paste image into code block / math block | Inserted after the block (not inside); message | U |
| EC-MED-31 | Play an audio block in the editor (any browser, either direction, light or dark) | The editor's own player: one round play/pause button that names its next action, a scrubber in the accent, the time; leaving the block or deleting it stops the sound; static renderings get the same player (EC-MED-33); in RTL the thumb and fill run from the right, and Right is later in both directions; while playing, thumb and time are painted every frame from `currentTime` | U,E |
| EC-MED-32 | A file card in either direction; a long name on a phone | The name sits beside its icon at the start side, the size at the far end; a long name gives way in the middle so its extension stays in sight | E |
| EC-MED-33 | Audio in a static rendering (a published page), either direction | `enhanceAudio` gives it the editor's player (play, position, time, labeled); the server's native controls stay the no-script fallback | U |
| EC-MED-34 | An audio block drawn before the player chunk has loaded | An empty player row holds its place (no native controls flash); the player fills it when the chunk arrives; offline, the native controls come back | U |
| EC-MED-35 | Media fails for good before the error box chunk has loaded | The box is drawn when the chunk arrives if the media is still broken; media that loads again first never gets one; a document that loads fine never fetches it | U |
| EC-MED-36 | No `uploader` is set | Files are kept in the document: pictures to 1 MB byte for byte, larger ones drawn at up to 2400 px, SVG as pixels, GIF as it is; video, audio and files to 8 MB, a file as something to save and never as a page. They survive JSON, HTML and Markdown and are never cut. `uploader: false` takes no files | U,E |
| EC-MED-37 | A file goes up while the upload rows are shown | `uploads.subscribe` tells of every step: the bar moves, and the row leaves when the file is there. An upload that is over in half a second shows no row at all. One that failed and stands in the text has no row: Retry is in its place only | U E |
| EC-MED-38 | The status bar names accessibility findings | One press goes to the next of them; a picture is selected with its field for the text | E |
| EC-MED-45 | The shape of a new picture: an icon, a tall photo of a phone, a wide banner, one whose size is not known | Its own size: a small one is not blown up to the width of the page, a tall one is not larger than the window and leaves no empty space under it; a width a person gave it comes first | E |
| EC-MED-46 | A picture, a file or an embed is added (slash, paste, dialog), also above a heading or a line with words, or in a cell | The caret is in an empty line under it, made in the same undo step unless one is there; words typed at once are a step of their own. A line across the page (divider, columns) brings none. One that is dropped brings none anywhere: it is selected where it lands | E |
| EC-MED-47 | Where the tools of a selected picture, video, sound or file stand | On the picture, at the end of its upper edge, and at the edge of the window while a tall one scrolls by; beside one that is too small; in the row of a file or a sound, which makes room. Never over words, in both directions; by finger they are in the docked bar | E |
| EC-MED-48 | A caption of several lines | Its lines follow the place of a small picture: start under start, center under center, end under end, in both directions, also when the size of the picture is only known once it has loaded. Under a wide one they are centered | E |
| EC-MED-49 | A flat or a scrolled picture where the tools and the bar that resizes it are level | The tools make room, step by step while the page scrolls: neither covers the other | E |
| EC-MED-50 | Several files at once, one of them stopped | They go up in the order they were chosen; progress and the cross that stops it are on the block itself, never in rows that push the page; undo brings the stopped one back | E |
| EC-MED-51 | Two sounds of one text, or a sound and a film | What starts later quiets the sound that plays; a film without sound does not; the length of a sound is told before it plays | U |
| EC-MED-52 | An accessibility finding in the status bar of a page | The area to press is larger than the words and grows upward: the page ends with its status row and does not scroll past it | E |
| EC-MED-53 | A file that gives no bytes: a dropped folder, a file moved or deleted since it was chosen | Refused as `unreadable`; its name is said, with what to do for a folder; the files beside it still come in | U |
| EC-MED-54 | The words of media in another format | The title of a sound is in the HTML, comes back and names its player; Markdown keeps the caption of an embed and the name of a file that never went up, and captions, titles and names come back letter by letter | U |
| EC-MED-55 | A private store: the link of a file, the download button, the same picture in several places, the covers and files of rows, a film whose address runs out | `resolveUrl` signs all of them, once for everybody who asks meanwhile; an address that is still good opens at once; one that cannot be signed is told; a film goes on where it was | U |
| EC-MED-56 | A picture at the end of the page is drawn anew: its upload ends, it is aligned or resized (Safari) | The page stays where it is, with a caption and without: a block that is measured (`container`) has the height of its picture before its content is laid out | E |
| EC-MED-57 | Right and Left on the scrubber of a sound, in both directions | Right goes on 5 s, Left goes back 5 s (a tenth of a short clip) | U |
| EC-MED-58 | A picture is made very small | Its corners get smaller with it (a share of the size, never more than the corner of the other blocks), so it stays a picture and not a pill | E,V |
| EC-MED-59 | A picture, a film, a sound or a file is turned into another kind of block, or is among blocks that are | It stays what it is; its caption and its address are not lost | U |
| EC-MED-60 | A picture, film or sound without an address, or with one that is refused | A box says that it did not load, so it can be seen, selected and deleted | E |
| EC-MED-61 | A video is pressed in Firefox, whose controls keep every press to themselves | It plays and is selected, with its tools; the Tab key stays in the controls | E |

## 7. Embeds & bookmarks

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-EMB-01 | URL normalization: `youtu.be`, shorts, `?t=`/`start=`, playlists, `m.youtube`, Vimeo private hash, Loom share, Figma node ids, Spotify types | Provider table maps to canonical embed URL with params preserved; unit table of 60+ URLs | U |
| EC-EMB-02 | Twitch needs `parent=<host>` | Added from `location.hostname` (multiple parents supported, incl. Expo DOM origin): explicit test | U |
| EC-EMB-03 | Provider not allow-listed / `http:` on `https:` page / X-Frame-Options blocked | Falls back to bookmark card/link; never renders an arbitrary iframe | U,E |
| EC-EMB-04 | Iframe steals pointer events while dragging/resizing/scrolling the page | Transparent shield overlay during drag/resize; `pointer-events:none` until focused (click to interact option) | E |
| EC-EMB-05 | Keyboard focus enters an iframe | `Esc`/documented key returns focus to the block; iframe has `title`; not a keyboard trap (WCAG) | E |
| EC-EMB-06 | Privacy: third-party load before consent | `clickToLoad` option (placeholder + thumbnail); `referrerpolicy`; `allow` minimal | U |
| EC-EMB-07 | SSR/static `<Content>` | Renders iframe with `loading=lazy` + `<noscript>` link, or link card per policy | U |
| EC-EMB-08 | Bookmark resolver failure/timeout/404/non-HTML (PDF/image) | Card with domain + URL; "Retry"; image/PDF URLs offer "Convert to image/file" | U |
| EC-EMB-09 | OG data hostile (huge image, script in title, relative favicon, `javascript:`) | Text escaped (DOM APIs), image via `<img>` w/ size limits, relative URLs resolved, protocols validated | U |
| EC-EMB-10 | SSRF through host resolver | Library docs + reference resolver block private IPs/metadata endpoints/redirect chains; test in reference impl | U |
| EC-EMB-11 | Paste a URL alone | Inline menu: *Link · Bookmark · Embed* (default per setting); `Esc` keeps plain URL | E |
| EC-EMB-12 | Embed aspect ratio unknown | Provider defaults (16:9, map 4:3…) stored in `aspectRatio`; resize keeps ratio | U |
| EC-EMB-13 | Dark mode embeds (Twitter/Spotify theme params) | Theme param added when provider supports it; otherwise neutral frame | V |
| EC-EMB-14 | An embed that has not loaded yet, is offline, timed out, or is refused by the page's CSP `frame-src` | A soft card in the note's colors and type (site name, address) with a quiet shimmer stands in until `load`; the frame is never shown before it loads (no white error page in dark themes); offline, failed and refused each say so in one line with "Open on {site}", plus "Try again" except when refused; back online it reloads by itself | U,V |
| EC-EMB-15 | A host page's CSP `frame-src` and the providers drift apart | Each provider names the sources its iframes load from; `embedFrameSources()` returns exactly those (YouTube only from `youtube-nocookie.com` with `noCookie`), so a host builds its policy from the table; a test resolves every provider and checks the list covers them with nothing extra. Iframes are sandboxed with `allow-scripts allow-same-origin allow-popups allow-presentation` and `referrerpolicy=strict-origin-when-cross-origin` | U |
| EC-EMB-16 | An embed drawn before the embed view chunk has loaded | The figure `renderHTML` draws stands in; its frame waits (no `load` goes unseen) and the view takes it over in place when the chunk arrives | U |

## 8. Links

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-LNK-01 | Autolink: trailing punctuation `.,;:!?)`, parentheses balance, `www.`, emails, IP/localhost/ports, IDN & RTL domains | Typing a space links the URL/www/e-mail/localhost/IPv4/IDN/RTL token before it (own undo step); trailing punctuation and unbalanced closers excluded; matrix of 32 strings in `autolink.test.ts` | U |
| EC-LNK-02 | `javascript:`, `data:`, `vbscript:`, mixed case, whitespace/control-char/entity-obfuscated, `java\nscript:` | All rejected by `urlPolicy` at input, paste, import, and render time (defense in depth) | U |
| EC-LNK-03 | Homograph / punycode lookalikes | Link popover shows the decoded host + warning chip for mixed-script hosts | U |
| EC-LNK-04 | `target=_blank` policy | `rel="noopener noreferrer"` always; `nofollow ugc` optional for user content | U |
| EC-LNK-05 | Click in edit vs read-only; Cmd/Ctrl-click; middle click; touch tap | Edit: a small card under the link says where it goes (the host in its own letters, a warning for a look-alike) and opens, copies or edits it; the caret stays in the words, and typing, `Esc`, a press elsewhere or leaving the link closes the card. The edit field opens at the same corner, for the whole link. By finger the docked toolbar has "Open link" instead, by keyboard the edit field has it. Modifier-click opens; read-only: opens (or `onLinkClick` for SPA routing) | U,E |
| EC-LNK-06 | Edit link with collapsed caret inside it | Edits the whole link range (text + URL) | U |
| EC-LNK-07 | Remove link from part of a link | Splits into two links (same attrs) | U |
| EC-LNK-08 | Paste URL over selected text / paste link with title | Wraps selection in link; HTML link text preserved | U |
| EC-LNK-09 | Internal `#block-id` links, relative URLs | Scroll+flash (opens ancestors); relative resolved via `resolveHref` hook | E |
| EC-LNK-10 | Very long URL | `overflow-wrap:anywhere`; no horizontal scroll; popover truncates middle | V |
| EC-LNK-11 | Link + code/bold/highlight combos; link inside heading/table/list | Mark order stable; export/markdown nesting correct | U |
| EC-LNK-12 | Popover near viewport edge / inside table cell / RTL | Flips/shifts; logical alignment. The selection toolbar stays if it was there and does not come while the popover is open: nothing pushes the popover away. In a window with room for only one of them the toolbar steps aside until the popover closes | E,V |

## 9. Marks, colors, fonts

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-MRK-01 | Toggle mark on collapsed selection (stored marks) and at word boundary | Applies to next typed text; cleared on selection move | U |
| EC-MRK-02 | Toggle on mixed range (half bold) | If any part not bold → make all bold; else remove (Docs/Notion semantics) | U |
| EC-MRK-03 | Mark exclusivity: code vs others; sub vs sup; link inside code | Per `schema.md §5`; commands disable conflicting buttons (`can()`) | U |
| EC-MRK-04 | Clear formatting on selection incl. block attrs (color/align) | Marks removed; block attrs optionally (`clearBlockFormatting`); links preserved unless chosen | U |
| EC-MRK-05 | Color tokens vs custom hex in dark mode | Tokens adapt; custom hex untouched but contrast hint on bg change | V |
| EC-MRK-06 | Paste text with inline colors (web: white bg / black fg / theme colors) | Neutral/near-default colors dropped; others mapped to nearest token (ΔE) or kept as hex per `pasteColors` | U |
| EC-MRK-07 | Paste font sizes/families (`11pt Calibri`) | Mapped to size scale / allowed families else dropped (`pasteFonts: drop\|map\|keep`) | U |
| EC-MRK-08 | Marks over atoms (emoji/mention) and across blocks | Only applicable marks apply; no schema violation | U |
| EC-MRK-09 | Highlight over link/code | Allowed; visual stacking tokens | V |
| EC-MRK-10 | Italic in Arabic | Emphasis style replacement (no synthetic slant) | V |
| EC-MRK-11 | Font family unknown/removed/custom font not loaded | Falls back via stack; layout stable (`size-adjust` metrics); no FOIT on text | V |
| EC-MRK-12 | Font size min/max & scale tokens in headings | Clamped; headings keep relative scale | U |
| EC-MRK-13 | Color is quiet: options, warnings, colored boxes, markers | One calm palette in light and dark. A database option is a dot of its color and its name in the page's ink; a colored box keeps its words in the page's ink; a warning is not orange. No marker has more chroma than the yellow pen, no tint more than .03 (yellow .045); warm tints in the dark stay nearly gray | U,E |
| EC-MRK-14 | A color of the palette is missing somewhere: a rule, a language, the menus, Word | Every color has its rules for words, blocks, markers, boxes and options, a name of its own in every language, and a print color. Bars and lines have 3:1 on a light and on a dark page | U |
| EC-MRK-15 | An app has brand colors, or wants fewer colors | `ui.colors` adds hex colors with a name to every color menu and takes built-in ones away. Text that has a color that is no longer offered keeps it | U |
| EC-MRK-16 | The colors take two lines and are chosen with the keys | Left and right go through all of them, up and down go to the line above or below | U |

## 10. Paste pipeline

Ordered stages (first that handles wins; each overridable via `hooks`): **1** files → **2** editor-native (`application/x-satrain+json`, then Satrain HTML) → **3** VS Code (`vscode-editor-data` ⇒ code block with language) → **4** markdown detection (heuristics: ≥ 2 distinct markdown signals) → **5** HTML (source-specific cleaners) → **6** plain text.

| ID | Source / scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-PST-01 | **Google Docs** (`<b id="docs-internal-guid-…">` wrapper, `font-weight:700` spans for bold, `aria-level` flat lists) | Wrapper unwrapped; bold/italic/underline from styles; lists nested by `aria-level`; headings from `<hN>`/styles; images via pipeline; the trailing `Apple-interchange-newline` break leaves no empty line | U |
| EC-PST-02 | **MS Word** (`mso-*`, `<o:p>`, conditional comments, `MsoListParagraph` + `mso-list`) | Conditional comments/XML stripped; list paragraphs rebuilt into lists; table cells cleaned | U |
| EC-PST-03 | **Notion/Confluence/GitHub/Slack/Teams/Gmail/Outlook** HTML | Source cleaners map their toggles/callouts/emoji `<img alt>`/quotes/mentions; unknown wrappers (`div` soup) → paragraphs; quoted email blocks → blockquote | U |
| EC-PST-04 | **Excel/Sheets** (`data-sheets-*`, styles, image+html clipboard) | Prefer table HTML over the screenshot image; TSV-only text offers "Insert as table" | U,E |
| EC-PST-05 | **Web pages**: `<style>`, `<script>`, tracking pixels, `<picture>`/`srcset`, lazy `data-src`, `<figure>`, inline colors | Scripts/styles dropped (schema allow-list); best image source chosen (largest `srcset`/`<picture>` candidate without art direction; a lazy placeholder never reaches the upload pipeline); figure → image+caption | U |
| EC-PST-06 | **VS Code / IDE** copy | Code block with language from metadata; indentation preserved; no highlighting spans | U |
| EC-PST-07 | **Markdown text** (with/without trailing HTML) | Detected → parsed to blocks (`markdown.paste:"auto"\|"ask"\|"never"`); `Mod-Shift-v` pastes literal text | U,E |
| EC-PST-08 | Plain text: single newlines vs blank lines vs tabs | Blank line = new paragraph; single newline = hard break (`pasteLineBreaks:"break"\|"paragraph"`); tabs preserved/in code; TSV → table offer | U |
| EC-PST-09 | URL only / URL list (`text/uri-list`) | Single → EC-EMB-11 menu; multiple → bullet list of links | U |
| EC-PST-10 | Paste into code block / inline code / math | Plain text only | U |
| EC-PST-11 | Paste block content into a table cell / list item / heading / caption | Cell, item: see 25 to 28. Heading: the first line goes on the heading, the other blocks follow it. A toggle's title or a caption: inline only (blocks flattened to text with spaces) | U |
| EC-PST-12 | Paste over a selection / over an atom selection / over multi-block selection | Replaces; atom selection replaced by pasted block; undo single step | U |
| EC-PST-13 | Paste same-document blocks (internal JSON) | New IDs; comments/uploadIds stripped; selection ends after pasted content | U |
| EC-PST-14 | Paste with `rtl`/`dir` attributes or Arabic text into LTR doc | Maps to `dir` attr (or `auto`); never force-flips the whole doc | U |
| EC-PST-15 | 5–50 MB paste / pathological HTML (100k nested `div`s) | Size guard + confirm; depth/size limited parsing; never freezes UI > 100 ms per chunk | B |
| EC-PST-16 | Paste during IME composition / in read-only / commentOnly | Ignored (composition) / blocked with message | E |
| EC-PST-17 | Mobile: iOS "Paste" permission prompt on programmatic clipboard read; paste menu | We rely on native `paste` events (no programmatic `navigator.clipboard.read()` on tap) | M |
| EC-PST-18 | HTML with `<meta charset>`/`<!--StartFragment-->` wrappers, BOM, NBSP, zero-width chars | Wrappers stripped; NBSP→space (except in code); ZWJ/ZWNJ preserved (Arabic/Persian/emoji) | U |
| EC-PST-19 | Pasted content depth/size exceeds limits | Flattened/truncated with issue event & toast | U |
| EC-PST-20 | `hooks.transformPastedHTML/Text/Slice` ordering & errors | Pipeline order documented; a throwing hook is isolated (`onError`), default pipeline continues | U |
| EC-PST-21 | Copy a formatted word inside the editor, paste it elsewhere in the same editor | Marks (bold, link, …) survive: bare inline slices are normalized inside a paragraph, never as loose text | U |
| EC-PST-22 | A paste or drop arrives before the lazy paste pipeline has loaded | `handledBy: "deferred"`; it lands cleaned, once, at the place it was made and in order, and what was typed meanwhile stays after it with the caret, also over a selection that was written over since; when the chunk cannot be fetched the plain text is pasted; the chunk is fetched when the page is idle | U |
| EC-PST-23 | The paste pipeline cannot be fetched (offline, blocked) | The words arrive as plain text, read from the HTML when that is all there is (a line per block, a tab per cell, no script or style text); files go to the uploads; when nothing can be read a notice says so; `clipboard.paste()` gives `done` to wait for the result of a deferred paste | U |
| EC-PST-24 | Paste or drop a picture (alone, or among text) on a heading, a toggle title or a caption | The picture goes under that block, in one undo step. A title and a caption take all the words and are never split in two; in a heading the first line goes on with it and what follows stands under it in its order | U |
| EC-PST-25 | Paste a table, spreadsheet cells or a toggle with the caret in a table cell | Cells fill the table from the caret's cell (or the one selected) on, and it grows when it is too small; with several cells selected exactly those are filled, by repeating or with the part that fits; header cells stay header cells; one copied cell at a caret is its words; a block a cell cannot hold arrives as its lines. The table is never cut in two | U |
| EC-PST-26 | Paste a block in a list item | An empty item gives its place away; in a line, a block stands under the words before the caret; headings, dividers, columns, page breaks and contents part the list, which goes on after them | U |
| EC-PST-27 | Paste several lines (or lines of plain text) in a list item | Each line is an item of that list, unchecked; the words after the caret stay behind the last one | U |
| EC-PST-28 | Paste list items in a list item, or in a line | A whole copied item stands beside the item, not under it; items of another kind keep kind and checked state; lists of one kind that meet are one list | U |
| EC-PST-29 | Paste the lines of a callout or quote into one of the same kind; paste a whole callout | No callout inside a callout; the caret is at the end of the pasted words | U |
| EC-PST-30 | Paste blocks into a code block | Every line is a line, without blank ones between; a block without words changes nothing | U |
| EC-PST-31 | Paste over a selection | What was selected gives way, in the same undo step | U |
| EC-PST-32 | Every kind of block pasted into every kind of place | No word lost, a valid page, no empty list left behind, one undo step | U |
| EC-PST-33 | A paste far below the character limit, one close to it, and one over it | Letters are counted only when the limit can be reached; what is kept is the same | U |
| EC-PST-34 | A list of tasks copied from GitHub or loaded as HTML: items that begin with a checkbox, some without one, numbered ones | Tasks with their ticks. Items without a box are a list of their own. A numbered list keeps its numbers and the box as `[x]` | U |
| EC-PST-35 | Pasted markup of any kind: divisions in divisions, line breaks, tables for layout | Every word stays, and words of two lines are never glued together; the first words join the line of the caret | U |
| EC-PST-36 | Pasted plain text that only looks like Markdown: `snake_case`, years, sums | Stays as written; a line of a Markdown paragraph is a line | U |

## 11. Copy, cut, drag & drop

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-CPY-01 | Copy multi-block / table cells / code / closed toggles | `text/html` (clean), `application/x-satrain+json` (lossless), `text/plain` (markdown-ish); closed toggle content included | U,E |
| EC-CPY-02 | Copy mention/date/emoji/math/comment-marked text | Nodes preserved in Satrain mime; plain text readable; comment marks stripped outside same doc | U |
| EC-CPY-03 | "Copy as Markdown/HTML/JSON" actions | Respect documented loss matrix (`schema.md §7`); clipboard API fallback `execCommand` | E |
| EC-CPY-04 | Cut then paste elsewhere / cut a block with an in-flight upload | Same as drag-move: `uploadId` travels; IDs preserved for *moves*, regenerated for *copies* | U |
| EC-CPY-05 | Copy some cells of a table | They are a small table on the clipboard, in every format (tabs and lines in plain text): never bare rows, which any other place takes for loose words | U |
| EC-CPY-06 | A mention, a date, an emoji, a formula, a file or a link card in the plain text of a copy or an export | It says its words: the label, the source, the name, the title or else the address; never a gap | U |
| EC-DND-01 | Drag block by handle (mouse) / long-press (touch) / pen | Ghost, drop indicator, auto-scroll; same logic for all pointers | E,M |
| EC-DND-02 | Drag a list item with children / a toggle with body / a column | Moves the whole subtree; the line only shows places it can go | E |
| EC-DND-03 | Drop into itself/descendant; drop where schema disallows (table in cell) | Over its own place no line, nothing moves; where a block may not go, the nearest place outside is meant | U,E |
| EC-DND-04 | `Esc` / right-click / window blur / lost pointer capture during drag | Drag canceled cleanly; state reset; no stuck ghost | E |
| EC-DND-05 | Auto-scroll in nested scroll containers / page scroll / virtual keyboard open | Scrolls the nearest scrollable ancestor; speed ramps; goes on while the pointer is past the edge of the window; stops at the ends of the page | E |
| EC-DND-06 | Drag text selection within doc (move) / with Alt/Ctrl (copy) / out to another app | Native PM behavior preserved; `data-dragging` visuals; drop into code/read-only handled | E |
| EC-DND-07 | Drop files onto a block / between blocks / onto table cell / outside editor | Position from drop coords → nearest valid gap (between two items the list parts around the file); outside editor ignored (no browser navigation to the file) | E |
| EC-DND-08 | Two editors on one page: drag between them | Default: not allowed for block handles (no cross-editor move); text/files drop uses paste pipeline (copy semantics); `crossEditorDrag:true` opt-in | E |
| EC-DND-09 | Drag in RTL; handle on the right; indicator geometry | Mirrored correctly; tested with screenshots | E,V |
| EC-DND-10 | Drag during remote edits / AI streaming | Drop position mapped through steps; if target disappeared → cancel with message | E |
| EC-DND-11 | Keyboard move (`Mod-Shift-↑/↓`) across container edges | Per EC-SEL-13; announces new position via live region | E |
| EC-DND-12 | Drag a database row/card vs block drag | Database pointer engine isolated (`stopEvent`), no accidental block drag | E |
| EC-DND-20 | Drop list items where only a list fits (above a heading, between paragraphs) | The items start a new list of their kind in ONE undo step (`blocks.moveWrapped`); a list left with no item goes with them | A |
| EC-DND-21 | Drop a block that is not an item between two items, at any depth; take it out again | The list splits around it (states, nesting, ids and numbers kept), one undo step; when the block leaves, the halves become one list | A |
| EC-DND-22 | Drop anywhere: before, after, between and inside every container, beside a block, by mouse, finger and keys | A line shows the exact place and depth everywhere over the page; where one list ends and another starts, an item goes to the list the pointer is on; the drop does what the line shows; the move keys follow the same rules | A |
| EC-DND-23 | A drop, seen frame by frame | The block travels from where the copy was let go (its reading side at the copy's reading side) to its place, its contents with it; the others make room; the line is in one gap or the next, never on the text between | E |
| EC-DND-24 | Somebody deletes or inserts a block in the moment the dragging pointer moves on, before the next frame | The pointer is read where it is, not where it was a frame ago: the block it is on is gone, so the move is canceled and says so; it never lands a line away from the pointer | E |
| EC-DND-25 | Files from the desktop are held over the text | The line of a dragged block shows where they will land, in lists, quotes, columns and cells too; the drop follows the same rule. Under the text of an item means before the list inside it. The line goes when the files leave the editor | E |
| EC-DND-26 | A block is dragged to the end of a page that just fits its window, or the drag is canceled with Escape | No scrollbar comes and goes: the named card at the pointer and the line do not count as height of the page; Escape puts the scroll back where it was. A large title that lands last is taller than its line: that is no reason to scroll either | E |
| EC-HND-01 | Block handle beside headings, quotes, task items and empty lines | Centered on the first line (a picture or a video: at its top), 3 px from the block's start edge (for a list item: left of its marker); follows scroll | A |
| EC-HND-02 | Hover on the paragraph inside a list item | The handle belongs to the item (and what is nested in it), not the paragraph; a later paragraph of the same item stays itself | A |
| EC-HND-03 | Touch screen (coarse pointer), any block on a narrow page | No handle beside the text: it lives in the docked toolbar and acts on the caret's block (the whole table from a cell). A tap opens the block menu, a drag moves the block in one undo step while the page stays put | E |
| EC-HND-04 | Pointer on the line, in its gutter, past its end, or in the air between two blocks | The handle stays with that line (the nearer block in a gap, switching at the middle); it goes only when the pointer leaves the rows or another control covers them | A |
| EC-HND-05 | Grip menu closed with Esc, block still selected, then `Mod-/` | The block menu opens again for that block (a selected block's caret sits between blocks, not inside one) | E |
| EC-HND-06 | Pointer on any cell of a table | The handle belongs to the whole table and sits beside its first row, clear of the row grips (never on the hovered row, over its grip) | A |
| EC-HND-07 | A block with a view of its own (toggle, formula, contents, embed, a host's block) | Its element carries the block's id like every other: the block menu opens on it with the keyboard, links reach it, it slides with its neighbors; what a toggle hides appears in place when it opens | E |
| EC-HND-08 | The `+` and the grip beside a block, under the pointer, pressed or with the menu open, light and dark | Soft squares of the same size; never a pill or a circle | E |
| EC-HND-09 | The pointer rests, and the page changes under it: a scroll, an edit by somebody else, a banner, a font or a picture that arrives late | The handle comes up beside the line that is under the pointer now, without a move; it does not ride along with the line it was beside, and is away while lines slide or the page scrolls | A |
| EC-HND-10 | A drag ends | The handle is beside the line the pointer is over, never back where the drag began; Safari's `pointerout` for a mouse that has not moved is not a leave | A |
| EC-HND-11 | The handle or its plus is pressed in the same moment as a change of the page | It takes the block that is beside the pointer at the press (`geometry/handle-hover.ts`) | A |
| EC-HND-12 | A key pressed in the same frame as a pointer move, or the mouse lying still while the text under it changes | No handle comes up beside what is typed; it is back with the next real move | E |
| EC-HND-13 | The pointer comes to rest in a cell while the part that follows it (column resize, tooltips) is still loading | The part is shown the newest place. An older one is never played again: the handle and everything else that follows the pointer would go back to it | U,A |
| EC-HND-14 | The pointer goes from the second column to the handle beside its block, across the first column | The handle stays with the block it stands beside, and what is dragged is that block, not the line between the columns | U,E |

## 12. Undo / redo

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-UND-01 | Typing grouping | Grouped by 500 ms pauses/word boundaries; formatting/rule/commands break groups | U |
| EC-UND-02 | Undo after input rule / typography / autolink | First undo reverts the transformation, second removes text | U |
| EC-UND-03 | Undo/redo in collab mode | Only what this editor did; remote edits are never undone | P,E |
| EC-UND-04 | Undo upload placeholder / completed upload | EC-MED-11/12 | E |
| EC-UND-05 | Undo AI commit / agent run | One step per AI commit; agent run = one group | U |
| EC-UND-06 | Undo block move/duplicate/delete/turn-into | Restores structure **and** selection; a move, a duplicate or a blocks-API edit is its own step on both sides (typing right after it is a new step) | U |
| EC-UND-07 | Undo across `setContent`/`documentKey` change | Not allowed (history reset); API doc; `keepHistory` option for programmatic reload of same doc | U |
| EC-UND-08 | History depth/memory with 10k-block doc | Cap 200 (prosemirror-history trims in batches of 20); steps store only changed ranges (Slice/StepMap), not documents | B |
| EC-UND-09 | Undo within database vs document | Focus decides which stack; documented; both announce in live region | E |
| EC-UND-10 | iOS/Android native undo UI (`historyUndo` inputs) | Mapped (EC-INP-24) | M |
| EC-UND-11 | Undo during IME composition | Ignored until composition ends | E |
| EC-UND-12 | Everything selected in a callout, quote or list, typed over or deleted, then undo and redo to the end | Every step comes back as it was, and nothing is added on top of a redo | U |
| EC-UND-13 | Undo again after an undo that left a block standing for the words of others | The second undo takes back its own letters and no other ones | U |
| EC-UND-14 | Undo and redo of a move, after others erased or formatted words in the block | The block goes back as it is now | U |
| EC-UND-15 | Undo of an attribute whose block somebody else joined to another one | Nothing is left to undo there, and older steps still undo | U |
| EC-UND-16 | I move a block, somebody else deletes it or joins it with another line, and I undo; or my undo of words meets their move of the block, and I redo | The undo of the move does nothing: what they took away stays away, and joined words are not there twice. Words that their move kept are not written a second time by my redo | U |
| EC-UND-17 | I made a toggle of a line and undid it, somebody else made it an item of a list and writes in it, and I redo | The toggle has no place there; the line stays an item, and every word is in it once and in order | U |
| EC-UND-18 | I undo a change around a block, somebody deletes the block and writes another one at that place, and I redo | Nothing of theirs is written twice, and undo and redo go on with the other steps | U |
| EC-UND-19 | I move a line, somebody else presses Enter in the middle of it, and I undo and redo | The line is two lines again, and every word is in one of them | U |
| EC-UND-20 | Somebody moves a line, I join it with the one before, they write in it, and I undo | Two lines again; their words, old and new, are in the one they came from and nowhere else | U |
| EC-UND-21 | Two people changed one block while apart, so for a moment it is there twice, and one of them undoes or redoes right then | The two are made one first; what each of them wrote is there once | U |
| EC-UND-22 | He writes in his copy of a line I made a toggle of, his copy becomes a block of its own, and I undo the toggle | His words are there once | U |
| EC-UND-23 | The notes that say which letter a rewritten one was at first are missing (a page from an older version), were dropped because there are too many, or make no sense | An undo still takes my letters only and leaves those of others. Notes hold numbers only, never words, and there are at most 1,000; one that claims letters that are not there costs nothing | U |
| EC-UND-24 | An undo or a redo goes wrong, and a letter or a block of somebody else that was on the page right before it is missing after it | It is put back in the same step, beside the letters it stood beside, in its line or in one of its own. A redo works as before | U |
| EC-UND-25 | Somebody moves the line I wrote in, or the block I made, or deletes the line or a part of it and brings it back, or takes back the bold that my letters are in, and I undo | My letters go where they are now, and theirs stay; a block I made goes if nothing in it is theirs. One undo is one step, and a redo brings it back. If their move brought my letters back after my undo, a redo leaves them there once, and the next undo takes them | U |
| EC-UND-26 | A command or a key that leaves the page as it was (a title made a title in a toggle, a letter typed over the same letter) | No step to undo comes from it, and what could be redone still can. If it was marked to end the step before it, that step is over all the same | U |
| EC-UND-27 | A page is written with letters, keys, commands, drags and pastes from other apps; then everything is undone and everything redone | Undone to the end it is the page that was opened, redone to the end the page that was written, and every page between is met again, ids included | U |
| EC-UND-28 | The place that a step of mine or its caret points at is not there any more, or is text now (seeds 829, 950 and 1050 with a broken undo) | The step is left out or the caret stands at the end of the page; undo never stops with an error, so the steps before it can still be undone | U |
| EC-UND-29 | Somebody erased my letters, I undo while they are gone, and then they come back with that person's undo | My redo writes nothing twice, and the letters are mine again: my next undo takes them | U |
| EC-UND-30 | Somebody pastes words, I write one or two letters into them, and they undo the paste | My letters stay, and they are still mine: my undo takes them, and a redo brings them back | U |
| EC-UND-31 | Somebody erases from one line into the next, with one or two letters of mine at the beginning of it, and undoes that | The letters are the ones they were: my undo takes mine, and a redo brings them back | U |
| EC-UND-32 | I undo and redo bold over words in which somebody else writes | Their letters keep their order and their look, and their caret its place | U |
| EC-UND-33 | I erased words, somebody writes one letter into the middle of them after my undo, and I redo and undo again | Their letter and their caret stay where they are | U |

## 13. Direction & bidi (see `i18n.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-BID-01 | Arabic paragraph then English paragraph (default `dir=auto`) | Each block lays out in its own direction without user action | E,V |
| EC-BID-02 | Typing the first strong char into an empty block flips direction | Caret/placeholder follow; no jump after first char; alignment follows `start` | E |
| EC-BID-03 | Numbers/punctuation/URLs/inline code inside RTL text | Correct visual order; inline code isolated and read in the direction of its own first letter (`unicode-bidi:plaintext`), so `x = -1;` keeps its semicolon last in a right-to-left page; LRM/RLM commands available | V,E |
| EC-BID-04 | Caret movement at run boundaries; `Home/End`; Shift+Arrow selection | Matches native visual movement; our keymaps don't intercept bare arrows. Blocks without a `dir` read right to left for Blink through `data-auto-dir` on the block under the caret (`direction` in CSS), so Shift+Arrow and Home/End/Cmd+Arrow match a plain `dir="auto"` editable (`bidi-caret.spec.ts`) | E |
| EC-BID-05 | Lists/tables/columns/callouts/toggles in RTL | Markers/borders/chevrons/columns/resize mirror; container `dir` honored | E,V |
| EC-BID-06 | UI RTL with LTR document and vice-versa | UI mirrors per locale; content per block | V |
| EC-BID-07 | Mention chip / date / emoji in mixed text | Chips are isolated (`bdi`-like); no scrambling of neighbors. Mention and date `unicode-bidi: plaintext`, emoji `isolate` (`bidi-blocks.spec.ts`) | V |
| EC-BID-08 | Copy RTL text to markdown/plain | Logical order preserved (no visual reordering); direction marks only if `markdown.bidiMarks` | U |
| EC-BID-09 | Slash menu/popovers in RTL at caret | Anchored at logical start; keyboard unaffected | E |
| EC-BID-10 | Windows `Ctrl+Shift` direction toggle (native) | Not intercepted; the document does not change | M |
| EC-BID-12 | A line with no letter yet (empty, `/`, `@`, `:`, `-`, `(`, `#`, digits, a chip alone) in a page of either direction | It follows the text before it (through lists, code and empty blocks; not from one table cell or column to the next), else the page: caret, placeholder and open menu are on that side; the first letter decides, except that what is typed for an open menu (`/he`, `:sm`) is not a letter of the page until the menu closes. A line of a block with Shift+Enter follows the block's other lines when they agree. The editor's DOM carries `data-auto-dir` and `data-auto-lines`, never a `dir`, never the stored document | U,E |
| EC-BID-13 | A list or an item in the other script of the page (Arabic in a left-to-right page and the reverse) | Marker or task box and indent are on the side the item's own first line starts; nested lists and mixed lists too; a `dir` on the list or the text is honored | U,E |
| EC-BID-14 | Lines that wrap in a paragraph that reads against its page (Arabic in a left-to-right page and the reverse), in Safari | Every line ends at the edge it reads from, with the caret in the paragraph or not; nothing moves when the caret comes in | A |
| EC-BID-15 | A quote, a callout or a toggle in the other script of the page, caret in it or not | The bar, the sign and the arrow stand beside the start of its first words, and the arrow points where they are read | U,E |
| EC-BID-16 | A phone number in groups, an amount with a sign, a date that begins with the year or an address (a link without Arabic words) in a line that reads from the right, or alone on it | It reads from the left (`+966 55 123 4567`, not `4567 123 55 966+`), from the first key on, and stays on the side of its line; the caret goes on at the line's end. Ranges (`10 - 20`), scores and rows of numbers follow the line. The stored content has no trace of it; a saved page: EC-BID-17 | U,E |
| EC-BID-17 | A page is saved and shown without an editor (`<Content>`, `getHTML`) | `<Content>` stands as the editor showed it, letter by letter: numbers, lines without a letter, the side of markers, bars and signs, and a direction the document has of its own. Every line ends at the same word and every block stands at the same height in the same width: the same spaces and letter shapes, the box a wide table scrolls in, a card's own document, the drawn equation, the sound's player (`drawContent`). It uses the same reader (`readingFor`). `getHTML` seals off the parts of EC-BID-16 with `<bdi>` in lines that read from the right by themselves, so they read forward in a mail too; the rest needs the stylesheet. An import of either gives the same document | A |
| EC-BID-18 | An indented Arabic line in a Latin page, or a Latin one in an Arabic page | The indent stands where the line starts to read, and stays there when the caret comes into the line and leaves it | U,E |
| EC-BID-19 | A file with a size in a page that reads from the right | The size reads as it is written: `12 kB`, and the Arabic one from the right | E |

## 14. Scripts, fonts, locale

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-LOC-01 | Webfont loading (FOUT) with fallback metrics | `size-adjust`/`ascent-override` in `@font-face` snippet; no layout jump; `font-display: swap` | V |
| EC-LOC-02 | CJK: `lang` required for Han glyph variants; line breaking `keep-all`; no italics | `lang` on root/blocks; options documented | V |
| EC-LOC-03 | Thai/Khmer (no spaces) word count & wrapping | `Intl.Segmenter`; `word-break: normal`/`overflow-wrap:anywhere` | U |
| EC-LOC-04 | Arabic letter-spacing (must be 0), tashkeel, kashida justification | Tokens ensure 0; justify mode documented per browser | V |
| EC-LOC-05 | Language changed while the page is open | The `locale` prop (or `editor.setLocale`) changes words, dates, direction and `lang` in place, in one frame. Document, caret, scroll, undo and open menus stay; no block is built again (a film plays on). `placeholder` follows its prop too. The size on a file row, the tooltip of a due date, "Untitled" on a page link and the quotes that are typed from then on follow too. Asked for without a connection, the language comes when the connection is back. In the playground the address chooses the sample, the list only the language | U,E |
| EC-LOC-06 | Missing translation key | Dev: `E_I18N_MISSING`; prod: English fallback + one-time event | U |
| EC-LOC-07 | Pseudo-locale `en-XA` | No clipping/overlap in any component (gallery screenshots) | V |
| EC-LOC-08 | Numerals: Western vs Arabic-Indic in counters/dates/counts | Display only; stored text unchanged. The find count and every plural `#` use the host digits too (`numerals` sets `Translator.setDigits`) with the locale grouping: "٣ من ٤٬٨٠٠" (U+066C), "3 of 4,800". | U,V |
| EC-LOC-09 | Arabic inside a code block or inline code | Letters join and keep their natural width (an Arabic-only `unicode-range` face from fonts already on the device, before the monospace stack); Latin code stays monospace; no letter-spacing | E |
| EC-LOC-10 | A language with a region (`en-GB`, `ar-SA`) | The words of the language, with the numbers and dates of the region | U |
| EC-LOC-11 | A tag that has no words of its own (`zh-HK`, `pt-AO`, `no`) | The nearest one of the same language and script (`zh-TW`, `pt-PT`, `nb`), never one that is written another way | U |
| EC-LOC-12 | A language of `@satrain/locales` | Has every message, the same parameters and the plural forms its own rules ask for (`node packages/tools/src/locales.ts check`) | U |
| EC-LOC-13 | The language of the browser is asked for with `loadLocale` | Only that language is fetched; one that is not there gives English | U |
| EC-LNG-01 | Parts in another language (a French quote in an Arabic page) | Block attribute `lang` (BCP-47, canonicalized, invalid dropped with an issue); rendered as the `lang` attribute (WCAG 3.1.2); Markdown reports it as a loss | U |
| EC-LNG-02 | Word count / word selection of mixed-language text | Each block segments by its own `lang` → container → document → `locale` option → runtime; block menu, More, Language | U |

## 15. Collaboration & sync (`collaboration.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-SYN-01 | History + collab both configured | The editor has one undo, its own, with every adapter that does not bring another | U |
| EC-SYN-02 | Seed race on new document | Exactly one copy (5-client test) | P |
| EC-SYN-03 | Peer with newer `schemaVersion` | Local read-only + banner; never writes | U,E |
| EC-SYN-04 | Offline for days then reconnect with stale schema/doc | Merge (Yjs) / rebase (OT); if schema newer on server → read-only + export-your-changes. With Yjs, a page that meets a block or a mark it does not know is read-only and writes nothing, or it would delete it for everybody. With steps, the same holds for one that cannot load the whole document, and a stored change that cannot be read (twice in a row) or cannot be shown (five times) stops the sync: status `error`, `sync.newerVersion`, `onError` once with `E_SCHEMA`; what was not sent stays on the page. Only a stored change does this: a listener or plugin of the host that throws, or one broken answer, is an accident, and the sync goes on by itself | U,E |
| EC-SYN-05 | Permission revoked mid-session | Editor switches to `readOnly` with banner; unsent local changes offered as downloadable JSON | E |
| EC-SYN-06 | Remote delete of block with open popover/menu/drag | Popover/menu closes; drag cancels | E |
| EC-SYN-07 | Two blocks, or two lists, tables, toggles or quotes, get one id (the same clipboard in two clients) | Both stay; one gets another id, and stays the block it is: when several people give it one before they hear of each other, nothing is there twice | P |
| EC-SYN-08 | Remote typing during local IME composition | Remote txs touching the composing block are deferred ≤ 1 s | E,M |
| EC-SYN-09 | Websocket flapping / sleep-wake / bfcache restore | Status debounced (no flicker); resync on `visibilitychange`/`pageshow` | E |
| EC-SYN-10 | 429/5xx from sync backend | Exponential backoff with jitter; while the network is down the status stays `offline` through every attempt; `sync:status:error` after threshold; manual retry | U |
| EC-SYN-11 | Two `<Editor>`s with the same doc id in one tab | Share one adapter instance (ref-counted) or warn; no double-seeding | U |
| EC-SYN-12 | Large initial sync (50 MB state) | Progress UI; editor read-only until synced (option: edit-while-syncing for OT) | E |
| EC-SYN-13 | Clock skew / client time used anywhere | No logic depends on client clocks except display; timestamps from server where stored | U |
| EC-SYN-14 | Convex: `Unsynced steps could not be flushed after destroy` | Surfaced via `onSyncError`; unmount path awaits `flush()` when possible | U |
| EC-SYN-15 | Reload / offline start of a Yjs document with a store-backed persistence | Stored state (base + update log) restored in order; loaded updates never re-written; creator never seeds a second copy; store errors reported, never thrown | U |
| EC-SYN-41 | One document in two tabs, both keeping it in the same store on the device | Each tab writes entries of its own and deletes only what it has read; nothing of the other tab is ever overwritten, also after a failed write | U |
| EC-SYN-42 | A room (`roomSync`, `useRoom`, `createRoomServer`): two people open a new one at once, the line drops, the page closes offline, a write fails, access is refused, the server dies | First content once with the same ids; offline words arrive later; "saved" only when stored; a refused person is read-only and keeps the text; who leaves is gone at once | U,E |
| EC-SYN-43 | Several people type, move, sort, undo and change lists, toggles and tables at once, on a bad line, with a crash of the server | One valid document on every screen and in the store, every id once; a client never gets stuck on a change its highlights cannot follow. In doubt a line stands twice | P |
| EC-SYN-44 | Somebody else types while I have a selection, a menu or a caret | Only what changed is touched: one letter is one small step; selected blocks and cells stay selected; the caret stays with the letter before it and follows its block; a range never takes in letters or paragraphs that were not in it, then it becomes a caret | U |
| EC-SYN-45 | A merge the schema does not allow (a callout emptied by two people, two blocks with one id, table rows of different lengths, a foreign element) | Repaired, never deleted: every screen shows the same at once and one editor writes it, as a change of its own, so the shared document holds what people see | U,P |
| EC-SYN-46 | Somebody's caret between two of their messages, while I or they write near it | It stays with its text; an old offset that arrives late does not pull it back; nothing is put between the letters of the document | U |
| EC-SYN-47 | I write in a block while somebody else moves, converts or deletes and rewrites it; also offline, after a reload, with the server gone | Every letter is there at the end, in one piece, in the block where it was written, and once; an emoji is never cut in half. The same when I close the page before the change of the other one reached me. Words in an empty line that somebody takes away come back. The one exception is a block deleted for good (EC-SYN-72, EC-SYN-78): fewer than twelve letters go with it | U,P |
| EC-SYN-48 | I write in a block that somebody else deletes | A page written offline comes back at its place; a letter or two go with the block | U |
| EC-SYN-49 | Undo and redo with other people here: a new block, a split, a join, a move, a conversion, a list, a table row or column in which somebody else wrote since | Each command is one step; an undo takes back what I did, keeps every word of others in its line, once, and leaves whole tables; the same with Yjs and with steps. The caret of the others stays behind the letter it was behind, also in the middle of a word, so they write on as if nothing had happened | U,P,E |
| EC-SYN-50 | Two people move the same block at the same moment and write in it | It is there once, with the words of both and a space between them | U |
| EC-SYN-51 | The server: a change arrives just as the last write ends; an old process stops while a new one runs | The change is stored and acknowledged like any other; nothing of the new process is overwritten | U |
| EC-SYN-52 | Several people have selected the same words, light and dark | The words keep their color and stay readable; the selections are mixed into the page | E |
| EC-SYN-53 | Somebody deletes the block, list item or table row I am writing in, or makes a picture of it | Nothing is added while I do not write. My next words begin a line (or an item) of my own at that place, without a space before them, never in a line of somebody else; a held Backspace erases nothing there; an undo that brings the block back brings the caret back | U |
| EC-SYN-54 | A merge leaves a table whose rows do not fit together, and several editors repair it at the same moment, or each alone while offline | They make the same cells, so the hole is filled once. A repair never makes a table grow: empty cells that only a repair made go before another row is made longer. Words in such cells stay | U |
| EC-SYN-55 | Several people have their caret at the same place, also at the top of the page | Their names stand on each other, each readable; the ones without room above hang below the line | U |
| EC-SYN-56 | Somebody changes the line in which my input method is composing a word | The word is composed on and is there once, in its place | E (Chromium) |
| EC-SYN-57 | The storage of the device is full, or closed | With a server that takes everything, nothing changes. Without one, or with the line down, the status is "Not saved" and closing the page asks first; it is tried again by itself | U,E |
| EC-SYN-58 | Two people move the same block to two places at the same moment, and write in it | It is there once, whatever it is (a toggle with its title, also beside the line it was made of, columns, a table), with the words of both once, also when both put it right before they hear of each other | U |
| EC-SYN-59 | Twenty people write at once | Every letter is there once on every screen; the faces above the page are drawn again only when somebody comes, goes or leaves the text | U |
| EC-SYN-60 | Several people press Enter in one line, or join it with the line before, at the same moment or while one is offline | Every break is there and every word once. At the same place, the second break makes an empty line; what each wrote stays. Two lines with the same words that two people wrote both stay | U |
| EC-SYN-70 | Somebody is here and not in the text | Their face is a soft shade of their color with a dark letter (light in the dark), and full again when they come back | E |
| EC-SYN-72 | An undo or a redo takes a block away, and somebody is writing in it: their letters have not arrived yet | They stay, down to one letter, as a line where the block was. (A block deleted on purpose takes such letters along when they are fewer than twelve) | U |
| EC-SYN-73 | Two people begin to write in one empty line, and one makes it bold at the moment the other's editor joins the two beginnings | Every letter is there once | U |
| EC-SYN-74 | Two people press Enter in one line at the same moment, on a page where lines were moved before | The end is there once, and no other line changes its place. What each wrote stays theirs: the caret is behind it, and an undo takes it | U |
| EC-SYN-75 | Somebody's letters come in while a merge has left a block without the one around it, and others write somewhere else before that is repaired | The letters are there once: nobody writes them again | U |
| EC-SYN-76 | Two people begin to write in one empty line, so it has two texts for a moment. One undoes theirs, or writes on, while the other moves theirs into the first text or is cut off | Every letter somebody has not seen yet stays, beside those it was written beside. What was taken out on purpose does not come back | U |
| EC-SYN-77 | With steps, somebody makes a toggle of a line, undoes that, moves the toggle, takes it apart with Backspace, or joins the line with the one above (also the last item of a list), while somebody else writes in it | Their words are there once, in the line, whoever reaches the server first. Two people who make something else of one line: it is there once | U |
| EC-SYN-78 | With steps, somebody deletes a block (or the toggle, table or item around it) while somebody else writes in it | From 12 letters on the line comes back with them, as with Yjs; a block that was empty comes back with a single letter. Fewer letters in a line with words go with it. Two small edits far apart in one line count together, so such a line may come back too | U |
| EC-SYN-79 | With steps, two or three people change and undo on one page before they see it of each other | One valid page for all. A sort, a move, a join or a new block of one never costs a letter of the other, and no line stands twice. A change that no longer fits is left out, and the sync goes on. Letters that both rewrite in one word at that moment can go. In a line that becomes code a mention is its name | P |
| EC-SYN-80 | With Yjs, somebody writes a mention, an emoji, a formula or bold words in a block while somebody else moves, joins or converts it | They are there once, with their look, in the block as it is now. Where they are not allowed (a line that is code by now) their words stay: a mention is its name, a formula its source | U |
| EC-SYN-81 | With Yjs, one update brings several deletions of one person, made before and after they saw my words | Each lost line is judged by the deletion that took it: what they had not seen comes back, what they took out on purpose does not, also when they have left by then. This holds for the last 32 times that a person deleted something after hearing something new, and for the last 64 such times of people who left; older ones are judged by the last note | U |
| EC-SYN-82 | A page that is read-only, locked, for comments only or at its size limit, or has a locked block, while others write | It shows what they write. It writes nothing itself, also where a merge left something to put right. Once it may be written on again, nothing of theirs goes | U |
| EC-SYN-83 | Somebody puts in something with a value no page takes as it is (a picture of 250 percent, a cell over 70 columns) while others are here | The value is put right on their page as it is for the others, in the same undo step: all have one page | U |
| EC-SYN-84 | A repair throws while nobody waits for it | The other repairs are made, and the page is told through `onError` | U |
| EC-SYN-85 | One breaks a line (Enter, a paste of several lines) while the other, offline, makes it code and writes at both ends of it | The words are on the page once, all of them, and the first line is code | U |
| EC-SYN-86 | My mention or formula became words, for somebody made its line code: I type on, replace a selection, undo and redo | The caret and the selection stand behind the whole name, an undo takes all of its letters and nothing else. (If my words were there first, the words of the thing are the other one's, and stay) | U |
| EC-SYN-87 | I have a table row selected (dragged from its end to its beginning) while somebody else adds a cell to another row | The change comes in, the table is whole again, and a caret stands where the selection was. Nothing throws | U |
| EC-SYN-88 | Bringing words back throws after a change came in (a fault of ours), in either engine | The change is on the page and the next one starts from the page of the server. `onError` is told | U |
| EC-SYN-89 | With Yjs, a bold letter is put into the shared document again (it changed places with others) in a line whose text stayed the same | It is bold for everybody, not only on the page of the one who wrote | U, F |
| EC-SYN-90 | Five people change one table at the same moment: rows, columns, merges, moves, undo | All have the same table within a moment. The cells a repair fills in never make it wider, so it does not grow by itself | U, F |
| EC-SYN-91 | Two people who are both offline change one table, each in another way, and come back (every pair of changes) | No words are lost or doubled, rows stay the rows they were, and the table is as wide as what the two added | U |
| EC-SYN-92 | Several lose the line and come back at the same moment | They see each other at once and repair in turn, one after the other | U |
| EC-SYN-93 | I delete many blocks, somebody else brings them back, and I undo | Every block is there once. (Before, 20 lines became 400) | U, F |
| EC-SYN-94 | Somebody writes one or two letters into words that my redo then takes away, and they move to the line the redo makes | They are still the undo of who wrote them | U, F |
| EC-SYN-95 | With Yjs, both offline: my undo puts an item back into a list, and somebody else joins that list with the line above it | The item is in the joined list, and nothing is there twice. Who deletes a block says that they had seen what was moved out of it before | U, F |
| EC-SYN-96 | Somebody breaks the line I wrote in, somebody else erases its end, and both undo that in the order in which they had done it | My words are in the one line again, and my undo takes them | U, F |
| EC-SYN-97 | With steps, somebody makes words bold while others break, join or move that line | The words are bold wherever they are now, and no other word is | U, F |
| EC-SYN-98 | The same with Yjs | The same. After several such changes of three people at once, one of them may be missing on a word; the words stay | U, F |
| EC-SYN-99 | With Yjs, one joins a line into a second one, and somebody else joins the second one into the first | Both lines are there, every letter once. An empty line may stay | U, F |
| EC-SYN-100 | I press `Backspace` at the start of a line before its rules are loaded, and others write meanwhile | The page follows the others, and the key counts where it was pressed | U |
| EC-SYN-101 | With Yjs, several people bring the same word back at once, and one of them had written in the middle of it | The word is there once, with what was written in it. All screens keep the same copy | U, F |
| EC-SYN-102 | With steps, a line with a mention of "x" in front of a typed "x" becomes code on another screen | Both are words in that line, each once. No second mention in a line of its own | U, F |
| EC-SYN-103 | With steps, I erase the beginning of a line and paste two lines there, while somebody makes it code | What I erased stays erased | U, F |
| EC-SYN-104 | With Yjs, two people move the line I write in, and one of them moves it again at the moment my words are brought into that copy | My words go along. Whoever knew them in another place has not deleted them here | F |
| EC-SYN-105 | With Yjs, I move a line into a list and close the page, while somebody who is offline makes plain lines of that list | The line is there, by itself on the page, with what others wrote in it | U, F |
| EC-UND-34 | I type a letter, erase it, and type the same one again, others bring something in, and I undo all of it | All of them go, however alike | U, F |
| EC-UND-35 | My redo finds no line for its words, because somebody took the line away, and then they bring the line back with my words in it | The words are mine again: my next undo takes them out | U, F |
| EC-UND-36 | With steps, two letters of somebody else went and came back in a line that I had moved, and I undo and redo the move | They stay: my undo takes only what I wrote. A caret behind them stays there when the line is moved, or when my undo takes two joined lines apart again | U, F |
| EC-SYN-106 | I bring back my words in an empty line with a redo, and somebody removes that empty line, or makes a table of it, at the same moment | The words are there: nobody had seen them in the line they removed | U, F |
| EC-SYN-107 | I press Enter and undo it, somebody makes a list of that line at the same moment, and a third one sees the words twice and takes one copy away before my undo arrives and takes the other one | The words are there, in the list | U, F |
| EC-SYN-108 | With Yjs, two people write one line anew at the same moment, a third one makes one line of the two, with my words in it, and that line is moved before anybody heard of it | My words go along: whoever brought them into the line looks after them | U, F |
| EC-SYN-109 | With steps, one person makes words bold, one moves their line and one breaks it or types in it, all at the same moment | Every letter is there once, every format and every break too. A repair writes only what differs: a format is put back as a format, and a kind of line as a kind | U, F |
| EC-SYN-110 | With steps, somebody writes a letter in the middle of words that somebody else makes bold at the same moment | It is bold too, whoever of the two was first | U, F |
| EC-COL-90 | The clock of a device is minutes off | Its person is seen, and is gone when the device falls silent: the age counts from when we first heard it | U |
| EC-SYN-71 | Somebody joins the line I write in with the one before it, or undoes the Enter that made it, before they see my last letters; or the line gets another id at that moment, because another block has the same | My letters go along into that line, beside the letters they were written beside; a line that only gets another id stays, with my letters | U |
| EC-CMT-01 | Two threads on identical/overlapping text | Both ids on the text (`excludes: ""`); `threadsAt` lists innermost first | U |
| EC-CMT-02 | Commented text deleted entirely | Thread becomes an orphan (`editor.comments.orphans()`), its `quote` is kept; nothing throws | U |
| EC-CMT-03 | Enter / merge inside commented text | The mark survives on both halves; merged ranges keep both ids | U |
| EC-CMT-04 | Copy → paste in the same document; cut → paste | Copy never duplicates a thread (marks shed); a cut that moves within the editor keeps the anchor | U |
| EC-CMT-05 | Paste HTML carrying `data-comment-thread` from elsewhere | Anchor stripped (a thread id from another document means nothing here) | U |
| EC-CMT-06 | `commentOnly` mode | Only `addMark`/`removeMark` of `comment` pass the guard; typing and other marks are refused | U |
| EC-CMT-07 | Export while threads exist | HTML/Markdown/text exports drop the anchors; canonical JSON and the Markdown sidecar keep them | U |
| EC-CMT-08 | Block-anchored thread whose block is removed | Reported as an orphan (index lookup, no scan); it is back with its sign when the block is | U |
| EC-CMT-09 | Comment store rejects `create` | `Result` error (`E_STORE`), no mark applied, document untouched | U |
| EC-CMT-10 | Document edited while the store is creating the thread | The range is mapped through the edits; the mark lands on the same text, also while the code that saves comments is still on its way; without a line the comment is refused with a reason and nothing is lost | U |
| EC-CMT-11 | Undo after commenting | Anchors are history-free: undo never removes a mark whose thread still exists in the store | U |
| EC-CMT-12 | Hostile thread id (`"><script>`, 10 kB) in JSON or HTML | Sanitizer drops the mark; schema never sees it | U |
| EC-CMT-13 | Two people answer, resolve and react at the same moment, or one answers while the other deletes the thread | Everything both did is there; a deleted thread comes back with the answer | U |
| EC-CMT-14 | Comments in a room, without any option | They are shared, kept on the device and there after a reload, with the name and color of each author | E |
| EC-CMT-15 | A thread is resolved, or open in the UI | Resolved words look like any others and open nothing; the words of the open thread are lit; the document does not change | U |
| EC-CMT-16 | A press on commented words when no panel is in sight | The threads there open beside the words, the caret stays in the text, writing on closes them; with the keyboard the answer has the focus. What was not sent is there again | E |
| EC-CMT-17 | The line for an answer is pressed | It becomes an editor in the same place and size | E |
| EC-CMT-18 | The page has no comments panel | A button above the text counts the open threads and opens the list of all, resolved ones too; on a phone a pressed thread opens at its words. A panel in sight takes the place of the button | U,E |
| EC-CMT-19 | A comment on a block, on selected cells, or with only a caret | A line is commented on its words, a picture, a table or a box as a whole, with a sign at its corner; cells are one thread on the words of each. Only an empty line or a space gives a hint | U,E |
| EC-CMT-32 | Commented words are pressed while their block is selected, or while words are marked | The thread opens at the first press. The end of a drag, a double click and a press with Shift mark words and open nothing | E |
| EC-CMT-33 | Commented words are tapped on a phone while somebody writes | The thread's sheet takes the place of the keyboard; it lay behind the keys. A press beside it gives the text its caret and the keyboard back | E |
| EC-CMT-34 | A thread is resolved, in a list or beside its words | It fades and what is under it moves up once; the focus goes on to the next thread, or to the tab after the last. The second press of a double click does not reach the next thread. Beside the words the card closes with the last one and the caret has the keys again; one that somebody else resolves stays open to be read | U,E |
| EC-CMT-35 | `<CommentsPanel>` as a child of `<Editor>` in a wide window, and the same page made narrow | Beside the words, level with them, and in sight while the page scrolls. Under 960 px the button above the text opens the same comments, as a sheet on a phone. Nothing is under the page | E |
| EC-CMT-36 | A comment of the list is pressed | Its words light up in the page and the caret is after them. They are not selected, so no toolbar comes | E |
| EC-CMT-37 | Two people wrote in a thread, seen in the panel, beside the words and in the sheet of a phone | Edit and delete are offered on one's own comments only, unless the host's `can` allows more. An answer has the name of who wrote it on both sides | E |
| EC-CMT-38 | A comment about a whole block of words, no page beside it (a phone) | Its sign stands at the first line, and the lines end before it: no word is under it, in both directions; the room goes with the comment | E |
| EC-CMT-20 | `@` in a comment | Offers the people of the editor's `mentions`; without them, the people in the document and those who commented. People stand before the days, and Enter right behind `@` takes the first of them. The menu does not close the comment | E |
| EC-CMT-21 | Threads in one another, pressed while a block or other words are selected | All threads of that place open, the smallest first; words in several threads stay easy to read | E |
| EC-CMT-22 | A hundred threads | The list is in the order of the words in the page, its tabs stay in sight, and writing is as fast as without them | E |
| EC-CMT-30 | The first letter of a comment, and the last one deleted | The button follows at once, not after a rest | E |
| EC-VER-01 | Diff two documents that share block ids | Blocks matched by id: edits are `changed` (attrs + word diff), never remove+add | U |
| EC-VER-02 | Diff documents whose blocks have no ids / ids regenerated | Exact content LCS, then same-type neighbors between matched anchors | U |
| EC-VER-03 | Blocks reordered | Only the blocks outside the longest in-order run are reported as `moved` | U |
| EC-VER-04 | Word diff of Arabic / CJK / emoji text | Unicode word boundaries (`Intl.Segmenter`); grapheme clusters are never split | U |
| EC-VER-05 | Huge text on both sides | Prefix/suffix trimmed; LCS skipped above the cell budget (one replace), never quadratic blow-up | U |
| EC-VER-06 | Restore a version | One content-replacing transaction, undo history kept, current content snapshotted first | U |
| EC-VER-07 | `<VersionHistory>` as a child of `<Editor>` in a wide window and on a phone | Beside the words, or behind a button in the corner of the page that opens a popover or a sheet. A sheet has one scroller, and no list in it is squeezed | E |
| EC-VER-08 | The moment of a version, in English and Arabic | "Today, 4:38 AM", "Yesterday, 6:58 AM", "Dec 23, 6:03 AM"; a change of the clock between does not move the day; all of it in the title | U |
| EC-SAV-01 | Many pushes while a save is in flight | Latest wins, one request in flight, versions never reordered | U |
| EC-SAV-02 | Save throws / network down | Backoff with jitter up to `attempts`, then `error`; `flush()` or `retryNow()` retries | U |
| EC-SAV-03 | Version conflict from the store | `conflict` status + `onConflict(remote)`; nothing is overwritten until `resolveConflict()` | U |
| EC-SAV-04 | Offline then online | `offline` status, queue paused, resumes on `online`. The line below the page keeps its height and its edge when it offers "Try again" | U,E |
| EC-SAV-05 | Page hide with an unsaved value | `beacon` hand-off is tried; `flush()` otherwise | U |
| EC-SAV-06 | The same value is saved again after a failure; the page is reloaded and saves its first change | `saveId` is the same on every attempt and in the beacon, and no other value ever gets it, also not after a reload: a server that ignores a second copy would drop a real save | U |

## 16. Load, validate, migrate, normalize

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-LOD-01 | Not-an-object / wrong root / `null` / empty string / empty doc `{type:"doc"}` | `Result.error E_INVALID_CONTENT` (never throw); empty doc → one empty paragraph | U |
| EC-LOD-02 | Unknown node/mark (newer schema or disabled feature) | Per `allowNewer`: readonly / preserve as `unknownBlock` / refuse; disabled feature → neutralized with issue | U |
| EC-LOD-03 | Missing/invalid attrs, wrong types (`width:"50%"`), out-of-range numbers | Clamped/defaulted with `E_INVALID_ATTR` issue; never silent | U,P |
| EC-LOD-04 | Duplicate/missing/malformed IDs | Repaired deterministically; issue emitted | U |
| EC-LOD-05 | Empty text nodes, text containing `\n`, `\u0000`, lone surrogates, BOM, bidi controls | Empty dropped; `\n` kept as text (lossless contract EC-LSS-09); NUL/lone surrogates removed with an issue; a leading BOM of a text input stripped; bidi/ZWJ/ZWNJ preserved | U |
| EC-LOD-06 | Extremely deep nesting (10k) / huge doc (50 MB JSON) | Iterative validation (no stack overflow); size limit → `E_SIZE_EXCEEDED` | U,B |
| EC-LOD-07 | `__proto__`/`constructor` keys, prototype pollution via attrs | Keys rejected; JSON parsed into null-prototype objects; test with hostile corpus | U |
| EC-LOD-08 | Other shapes (BlockNote-style JSON, HTML strings, Markdown) as `content` | `contentType` explicit; an optional importer maps BlockNote JSON; auto-detect disabled by default (no guessing) | U |
| EC-LOD-09 | Migration chain v0→v1→… with fixtures; migration throws | Failure isolated: original JSON preserved, editor opens read-only with error, nothing overwritten | U,P |
| EC-LOD-10 | `content` prop identity changes each render (inline object literal) | Ignored unless `documentKey` changes (documented; dev warning "content changed without documentKey") | U |
| EC-LOD-11 | Same JSON loaded twice → `canonicalize` equal; getJSON(setContent(x)) idempotent | Property test: `normalize(normalize(x)) = normalize(x)` | P |
| EC-LOD-12 | IDs after `ready` | Never null | U |
| EC-LOD-20 | A page opens, long or with private media | It is drawn once: node and mark views are known when the view is made, never brought by a plugin (ProseMirror would draw the whole page a second time and sign every private address twice) | U |
| EC-LOD-23 | A page with equations opens; the code that draws them comes a moment later | The page does not move: an equation is at least one line tall, and until it is drawn it takes the room its source says it will need (fraction, one in another, root, sum, integral, rows; within 5 px, one over another too; more only for five rows). So does a page to read (`<Content>`), which shows the source in that room | E |

## 17. Modes & permissions

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-MOD-01 | Switch `edit → readOnly` with open slash/bubble/link popover/drag in progress | Overlays close, drag cancels, selection preserved, no remount | E |
| EC-MOD-02 | `checkOnly`: tasks toggle, nothing else editable | Checkbox transactions allowed through guard; typing/paste/drop blocked | E |
| EC-MOD-03 | `commentOnly`: add/remove `comment` marks only | Guard allows only comment mark steps; UI shows comment button only | U,E |
| EC-MOD-04 | Locked block (`lock`) edit attempt | Blocked; subtle shake + announcement; drag/delete disabled | E |
| EC-MOD-05 | Read-only: links, embeds, toggles, tabs in code, copy, find, text selection | Links open; toggles open/close (view state); copy/find work; selection allowed (no `user-select:none`) | E |
| EC-MOD-06 | Read-only styling vs disabled | No "disabled" graying for content; chrome hidden; caret hidden | V |
| EC-MOD-07 | Print/PDF | Chrome hidden; page breaks; the dark looks are for screens, paper is light; fills that are signs are kept (`print-color-adjust`), placeholders and other people's carets are not printed | E,V |

## 18. Overlays & layering

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-OVL-01 | Multiple overlays (slash + bubble + link + comment composer) | Overlay manager: exclusive groups, priority, stack; `Esc` closes top-most; no MutationObserver coupling | U,E |
| EC-OVL-02 | Host modal with transform/`overflow:hidden`/z-index wars | Portal root inside editor root + optional native top layer (`popover="manual"`), fallback to `position:fixed`; tested inside a transformed dialog | E |
| EC-OVL-03 | Shadow DOM / iframe hosts | Portal target resolves to the shadow root; Floating UI boundary correct | E |
| EC-OVL-04 | Scroll inside nested containers / window resize / zoom 200–400 % / pinch zoom | Popovers track anchor (`autoUpdate` while open); reflow without clipping | E |
| EC-OVL-05 | Focus return after closing popovers; focus trap in dialogs/sheets | Focus returns to the editor at the preserved selection; dialogs trap & restore | E |
| EC-OVL-06 | Host focus-trap libs (inert dialogs) around the editor | Editor inside dialog works; overlays portal inside the same trapped subtree | E |
| EC-OVL-07 | Outside click vs click on another editor/portal | Closes own overlays only; ignores clicks inside own portal root | E |
| EC-OVL-08 | Sticky host header obscuring anchored popover | `collisionPadding` config; default respects `scrollMargin` | E |
| EC-OVL-09 | Host with its own toasts (`notices={false}`) | The editor shows no notice toast; every notice still reaches `editor.on("notice")` in words a person reads (never an address or a developer message) | U |
| EC-OVL-10 | Menu opened from the grip or by keyboard | The focused list draws no ring of its own (no square ring inside the rounded menu); exactly one highlighted item shows the place | E |
| EC-OVL-11 | Shortcut hints in a right-to-left menu, slash menu, tooltip or shortcut list | Keys read left to right (`⌘D`, `1.`), never mirrored by the Arabic line (`D⌘`, `.1`). The find bar's option labels (`.*`, `ab`, `Aa`), command palette keys and inline menu hints are isolated (`<bdi dir="ltr">`, `dir`), never `*.`. | U |
| EC-OVL-12 | A menu opens before the library that places overlays is here, or it never comes | It shows at once beside its anchor, flipped at the edge and inside the window, follows scrolling, and does not move when the library takes over (1 px); no menu takes keys unseen | E |
| EC-OVL-13 | Keys pressed before the part they are for has loaded: `/head`, Enter and a title typed at once; the shortcut of the palette, the shortcuts, find or a link and the words behind it; a pointer resting on a column border; a part that never loads | The keys wait, in order, and reach the part when it is there. After three seconds, or when the part cannot be loaded, they go to the text. A missing part never takes the editor down | E |
| EC-OVL-14 | Any overlay, also one with a class of its own (the block handle), in the moment between its mount and its placing | It is not seen and takes no clicks; it can hold the focus. No painted frame shows it in the corner of the page | U |
| EC-OVL-20 | A press beside an open menu, popover or panel: on a line, a check box, another button, the other editor; by mouse, finger or pen; in a shadow tree | It closes, and the same press does what it does without the menu; the focus stays where the press was. Its own button closes it and does not open it again. A press in its submenu, or in a panel it opened, closes nothing. A finger that scrolls closes nothing. The lists that follow what is typed (`closedBy="caret"`) stay while the caret stays with the words. That holds for a surface that keys opened, for what a menu led to, and when the page moves under a finger that is down | E |
| EC-OVL-21 | Something half typed in a panel (a link, an address, a size, a comment, a property, a question or a goal for AI) and the panel is left by a press beside it or by `Esc` | Nothing is applied and nothing is lost: opened again for the same thing it has the words again. Using it, or Cancel, ends the draft. An answer of AI is kept by a press beside it; `Esc` and Discard drop it | E |
| EC-OVL-22 | The first menu a person opens on a page: its state changes and the document does not | It is seen at once beside its block. `useEditorState` asks its selector again when the selector is another function, so an answer never outlives the props and state it was made from |
| EC-OVL-23 | The tools of a picture and of selected cells; signs, colors, dates and commands by finger | One row of buttons, never stacked; a target of 44 px; a sheet is filled to both sides | E |
| EC-OVL-24 | A menu goes a level down or back, or opens on a list with a choice made before | The row that is marked is marked in the frame the list is drawn in: never another row first | E |
| EC-OVL-25 | A menu, a popover, a toolbar or the handle of a cell appears or goes, far from the corner of the window | It grows out of its own edge beside what it belongs to; on no frame is it more than a few px from its place (`scale` is applied over the `transform` that carries the place, so the origin moves with it). One that comes back while it still fades is on the page once: the picture of it is gone in the same moment | U,E |
| EC-OVL-26 | The theme changes, by the option or by the system | Everything changes in the same frame: links and buttons whose color follows the pointer softly do not fade behind the page | E |
| EC-OVL-27 | A sheet on a phone comes or goes | What is in it comes and goes with it; it is empty or faint on no frame | E |
| EC-OVL-28 | A row of a menu opens a panel (a filter), and `Esc` closes it | The row is gone: the focus goes to the button the menu belongs to, never to nothing | E |
| EC-OVL-29 | A button is tapped, or gets the focus from a press or a menu that closes; something opens while the name of a button is shown | A tooltip is only for a mouse that rests and for the keyboard that came to the button. It is gone in the frame anything opens, without fading | E |
| EC-OVL-30 | Three presses mark a whole block, by a quick hand or a slow one | Its bar comes once, after the last press; it does not come and go between the second and the third. It waits as long as this hand took between the first two | E |
| EC-OVL-31 | A menu or a grip looks for the first line of a text, and the browser gives a box for each word (Safari, Arabic) | The line is all its boxes together, and a box around several lines is no part of it | U |
| EC-OVL-32 | Words in the middle of a line are selected | The toolbar stands over the middle of the selection, not over its beginning; near an edge it moves only as far as it must | U,E |
| EC-OVL-33 | A menu inside a menu: with the mouse across a corner, with the arrow keys, right to left, near the edge, on a phone | It opens beside its row on the side where there is room; going to it across another row does not close it; the arrow that points to it opens it and the other one closes it; on a phone it takes the place of the menu | U |

## 19. Mobile & touch

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-MOB-01 | Keyboard show/hide; rotate; split-screen; hardware keyboard on iPad | MobileToolbar follows `visualViewport`; caret kept in view; no layout jump on hide | M,E |
| EC-MOB-02 | iOS Safari focus scroll quirks / Android `resize` modes | `scrollIntoView` with margins; `interactive-widget=resizes-content` guidance; tested in WebKit emulation | M |
| EC-MOB-03 | Long-press conflicts: drag vs selection vs context menu vs link preview | 250 ms long-press on handle only; content long-press = native selection; `-webkit-touch-callout` managed | M |
| EC-MOB-04 | Native selection handles and the system's own menu vs our toolbars | One toolbar: the docked one, in its "selection" context. The system puts its menu above or below the words as it likes, so nothing of ours floats there. Only with `mobileToolbar={false}` a selection bar hangs under the selection, inside the window, clear of the handles; near the keyboard it goes over the selection. The focus stays in the text. | E |
| EC-MOB-05 | Double-tap zoom / pull-to-refresh / overscroll in webviews | `touch-action: manipulation`; `overscroll-behavior: contain` on the scroller | M |
| EC-MOB-06 | Dictation, autofill bars, Scribble (Apple Pencil) | Input events handled as composition/insert; no duplicate text | M |
| EC-MOB-07 | `inputmode`/`enterkeyhint`/`autocapitalize` per block/locale | Set on contenteditable root and updated per block type | E |
| EC-MOB-08 | Accessibility text scaling (Dynamic Type / Android font scale) | `-webkit-text-size-adjust`; layout reflows (no clipping) | M,V |
| EC-MOB-09 | Safe areas / PWA standalone / notch | `--satrain-safe-*` from env or prop (Expo) | M |
| EC-MOB-10 | 44 px targets for handles, grips, chevrons, checkboxes | Hit-area expansion via pseudo-elements; automated size audit in e2e (`pointer:coarse` emulation) | E |
| EC-MOB-11 | Android Back / iOS swipe-back with sheets open | Host handles; library exposes `onRequestClose` & `useOverlayBackHandler` | M |
| EC-MOB-12 | An iPhone moves the page for its keyboard, and everything fixed with it | The drop line, the dragged copy, the border guide and the handles of a table are drawn where the page is (`fixedShift`) | U |
| EC-MOB-13 | A tap on "8:30 AM" in a cell: the phone puts the caret at the start of the next cell | The caret is in the line that was tapped; moves that come later are left alone | E |
| EC-MOB-14 | The keyboard goes away with the caret in a table | The handles of the table go too, and stay while a menu of theirs is open | E |
| EC-MOB-15 | `/` on a phone | The list takes all the room above the keyboard but the line being typed; after the `/` the line says "Search blocks" until the first letter | E |
| EC-MOB-16 | Safari moves the page over the open keyboard, so nothing is covered any more | The bar still knows that the keyboard is open (`ViewportState.keyboard`): no room for the home indicator, a calm floor under it and under the list, wherever the editor stands in the page; it never lies over the line being written | U |
| EC-MOB-17 | A link in the text on a phone, where nobody can hold Mod | A tap places the caret; the bar then has "Open link" first in its row, which does what Mod-click does | E |
| EC-MOB-18 | A picture, an embed or a divider tapped on a phone | It is selected and its tools are in the docked bar. No keyboard and no slide of the page: for the browser the text is not editable for that moment. The next tap in the text can be typed at. A finger that comes down on it to scroll changes nothing: who is writing keeps the caret and the keyboard | E |
| EC-MOB-19 | A cell of a database tapped once on a phone | It is there to write and the keyboard comes; a second tap is not needed. With a mouse one click still only selects it. A list of choices comes without the keyboard, also when a name was typed just before; the first key of a real keyboard starts its search | E |
| EC-MOB-20 | A sheet whose field arrives after it (a comment on a word: a late chunk with an editor in it) | The sheet stands on the keyboard as soon as there is something to type in; it is never behind it | E |
| EC-MOB-21 | A finger rests on a word low on the page until it is marked; the page slides up for the keyboard; the finger is lifted | The word stays the only thing marked and in sight (an iPhone marks everything as far as the text now under the finger). A finger that moved keeps what it reached | E |
| EC-MOB-22 | A phone on its side with its keyboard open leaves less than two lines of the page | The docked bar steps aside for the line being written and is back when there is room (Safari with its row of tabs leaves nothing at all: the same for any page) | E |
| EC-MOB-23 | The list of `/` opens before its rows or the docked bar are there, grows while one types, or the page above it gets its height late | In no frame does it cover the line being typed: the room under the page comes with the list itself, and the line is moved clear again after every such change. Somebody who scrolls by finger or wheel is left alone until the next letter | A |
| EC-MOB-24 | A block dragged by a finger to the edge of the screen: the page scrolls under it, then the finger goes on | The drag goes on to where the finger lifts; the browser never takes the finger for a scroll of its own (every grip that drags at once is `touch-action: none`, whatever other rule matches it; a handle or a "+" bar of a table lets a thumb scroll and is dragged after a rest) | E |
| EC-MOB-25 | A field with small letters takes the keys on an iPhone | Safari zooms the page in for letters under 16 px and leaves it so: under a finger every field and every editable text is at least 16 px, and the text it stands in for is as large | E |
| EC-MOB-26 | Words, a table or a picture pass behind the bar of a phone, light and dark | The bar is solid and the page fades out below it: nothing is readable between its signs or under it | E |
| EC-MOB-27 | On a tablet a button of the docked bar opens a list, which is a panel there and takes the focus from the text | The bar stays while the list is open, the list stands over it inside the window, its rows are 44 px high, a choice is made at the caret, `Esc` gives the text the focus back and the bar stays | E |
| EC-MOB-28 | A tap on the handle of a row or a column on a phone: the sheet opens while the finger lifts, and the click of the same tap comes after it, where the shade is by then | Only a press that began on the shade closes the sheet; the sheet of the handle stays open | E |
| EC-MOB-29 | A finger taps a link in the table of contents while nobody is writing | The heading stands near the top of the page to read on, and no keyboard opens. Somebody who is writing, or uses a mouse, has the caret in the heading | E |
| EC-MOB-30 | The editor is in a frame, and the phone's keyboard opens | A frame's own window does not know of the keyboard. Of one origin with the page around it, the docked bar stands clear above the keyboard and Safari's row; of another origin it stays at the end of the frame | U |
| EC-MOB-31 | A finger rests on something that is dragged or pressed (a row's handle, a cell, a divider) in Safari | No text is marked around it. Safari knows `user-select` only with its prefix, so every rule has both | E |
| EC-MOB-32 | A long press marks words, and they come to lie under the docked bar (the page moves for the keyboard meanwhile) | The page glides until they stand clear above the bar. More than fits above the bar is left where it is | E |
| EC-MOB-33 | Nothing of the editor is open, on an iPhone | The page runs on under Safari's buttons as any page does. The empty host of our menus is not displayed: a box above the page, even an empty one, made Safari paint a solid strip there | E |
| EC-MOB-34 | A list or a popover opens on an iPad while the keyboard is up | It stands at its words, between the top of the visible part and the docked bar. Safari measures boxes from the visible part and draws fixed ones from the page behind the keyboard, so it stood as far above as the page had moved | U |
| EC-MOB-35 | The keyboard of an iPad was hidden with its own key, and the text is tapped | The first tap brings the caret and the keyboard. The bar comes once the tap has landed: Safari gives no click to a tap under which something new appears | E |
| EC-MOB-36 | `/` is typed at the end of a line that is nearly full | The words that say what it does fade out at the end of the line, never cut through a letter. They wrapped, and the paragraph grew a line for them | E |
| EC-MOB-37 | A sheet holds more than it shows (blocks, a date, signs, comments) | It dissolves over one row toward the edge behind which there is more, wherever it is stopped, and is whole at its end. No letter is cut | E |
| EC-MOB-38 | The toolbar of the phone comes and goes under an editor with something below it on the page | Nothing on the page moves. Only when the last line would be behind the toolbar is there room added for it | E |
| EC-MOB-39 | `/` on a short page on a phone, where the list does not cover the line | Nothing on the page moves, and no empty room is left when the list closes; room that was needed goes with the list as soon as nothing jumps by that | E |

## 20. Accessibility

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-A11-01 | Screen reader (NVDA/JAWS/VoiceOver/TalkBack) in edit mode | Role/labels per `design-system.md §8`; structural announcements (heading level, list item n of m, table header) | M |
| EC-A11-02 | Live-region spam (typing, remote edits, progress) | Debounced, deduped, polite; milestones only for progress | U |
| EC-A11-03 | Drag-and-drop alternative | Keyboard move + menu + announcements | E |
| EC-A11-04 | Inputs inside atom NodeViews (caption, URL field, db cells) | `contenteditable=false` wrappers with real `input`s; focus/blur bridge; `Esc` returns to node selection | E |
| EC-A11-05 | Heading-level skip, missing alt, empty link text | Optional "accessibility checker" panel & status-bar hints (never blocks) | U |
| EC-A11-06 | Forced colors / high contrast / reduced motion / text spacing / 400 % zoom | Per `design-system.md §8`; axe + injected-stylesheet tests. With reduced motion a line is where it belongs in the same frame: no transition on what never asked for one | E,V |
| EC-A11-07 | Task list semantics | Real checkbox semantics (`role=checkbox` + `aria-checked`) in edit & read-only | E |
| EC-A11-08 | Table semantics inside editor | Header cells `scope`; row/col counts exposed; keyboard navigation | E |
| EC-A11-09 | Skip links and landmarks | "Skip toolbar" link, toolbar landmark, content `main`-agnostic (host decides) | E |
| EC-A11-10 | Language changes announced | `lang` attrs on blocks/spans where set | U |
| EC-A11-11 | Safari leaves the focus on the page when a button is clicked | The clicked button has the focus, as in other browsers: `Esc` still closes the find bar after "Replace all" and a sheet returns the focus to its opener; buttons that keep the caret in the text are left alone |
| EC-OBS-01 | `editor.diagnostics.metrics()` | `readyMs`, `mountMs`, transaction/change/search counters, `lastTransactionMs`, `lastSearchMs`, upload lifecycle counts, `memoryEstimateBytes` that grows with the document | U |
| EC-OBS-02 | `performance.mark("satrain:*")` timeline | `satrain:ready`, `satrain:change`, `satrain:search`, `satrain:mode`, `satrain:destroy`, `satrain:upload:*`, plus `performance.measure("satrain:mount")`; absent `performance.mark` is fine | U |
| EC-OBS-03 | `onEvent` firehose for host APM | Every event with its typed payload, before the handlers; a throwing callback is logged and never breaks the editor | U |
| EC-I18N-11 | Pseudo-locale (`pseudoLocale(base)`, playground `en-XA`) | Every message is accented, ~35 % longer and wrapped in `⟦…⟧`; `{param}`s and plural/select syntax stay intact; the toolbar and page do not overflow and axe stays clean | U,E |
| EC-I18N-12 | Locale completeness check (`npm run i18n:check`, part of `lint:scripts`) | Every locale has the keys of `en` (parity), the same `{params}`, a plural `other` branch and balanced braces | U |

## 21. Security

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-SEC-01 | Paste/import hostile HTML: `<img onerror>`, `<svg onload>`, `<math>`/mXSS, `<style>`, `<form>`, `<object>`, `<iframe srcdoc>` | Schema allow-list drops everything unknown; DOM-API rendering; corpus of 200 payloads (OWASP/PortSwigger lists) must yield inert docs | U |
| EC-SEC-02 | CSS injection via color/font/size attrs | Colors validated by strict grammar; fonts allow-listed; sizes numeric-bounded; no attr value reaches `style` unvalidated | U |
| EC-SEC-03 | `javascript:` etc. in link/media/embed/bookmark/mention `href` | EC-LNK-02 policy applied at all sinks, including `<Content>` SSR and exports | U |
| EC-SEC-04 | iframe embeds | Provider allow-list; `sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"` only for cross-origin providers; `referrerpolicy`; minimal `allow` | U |
| EC-SEC-05 | Prototype pollution / ReDoS / zip-bomb / JSON bomb | EC-LOD-06/07; input rules fuzzed with ReDoS corpus; import size limits | U,P |
| EC-SEC-06 | Markdown import with raw HTML | Parsed through the schema (DOMParser → PM), never inserted as HTML | U |
| EC-SEC-07 | Trusted Types / strict CSP hosts | No `innerHTML` with dynamic data in library code (lint); documented CSP requirements (`style-src-attr`) | U |
| EC-SEC-08 | AI: key exposure, prompt injection, URL injection, tool abuse | Proxy-only; delimiting; `urlPolicy` on outputs; confirm gates; call limits (`ai.md §A.5`) | U |
| EC-SEC-09 | Upload: MIME spoofing, polyglot files, SVG scripts, path traversal in names | Magic-byte sniffing; images via `<img>`; keys generated server-side; `nosniff` | U |
| EC-SEC-10 | Telemetry/PII | No content in events by default; opt-in `includeContent`; no network calls from the library except configured adapters | U |
| EC-SEC-11 | Supply chain | Lockfile, `npm audit signatures`, dependency review, license gate (no GPL/AGPL/MPL runtime deps), secret scanning | L |
| EC-SEC-12 | `window.open`/`rel` tab-nabbing; `target` injection | Only `_blank` allowed with `noopener noreferrer` | U |
| EC-SEC-13 | HTML that is written from a document | It keeps the words of the document apart from its tags | U |
| EC-SEC-14 | Somebody who may write sends an address, a style or a cursor place through a shared document that no loader has checked | The page checks where it draws: only allowed addresses and formats, and a place that is none is not shown | U |
| EC-SEC-15 | Small input that costs much: an address, unknown blocks, marks, pasted tags, a formula | Read in one pass, or refused with an issue; the page goes on | U |
| EC-SEC-16 | A map address that is not well encoded, pasted attributes without a proper name, private addresses in every way they can be written | The page still draws, the words are pasted, `isPublicFetchUrl` and the rule for addresses say no | U |
| EC-SEC-17 | A file somebody else made (SVG, ZIP, lossless HTML, Markdown), and a search with many stars in a long paragraph | Read in one pass, or refused with a typed error; nothing of it becomes a tag | U |
| EC-SEC-18 | A database somebody else filled: names that are no functions, dates no calendar has, texts that grow, cells a spreadsheet would run, very long cells | An error in the cell and not on the page; the file holds text; read in one pass | U |
| EC-SEC-19 | Somebody hostile in a shared document: values and blocks no editor would write, blocks inside each other without an end, words about the presence of others, and more than a room can hold before it is open | The page goes on, is the same for everybody, and keeps the words of all. More than 100 levels are shown without the blocks around them. Only the line of a person says who they are. The line that sends too much, or what nobody can read, is closed | U |
| EC-SEC-20 | The store of the browser is full, or one of several stores fails while a page is saved, loaded or cleared | The newest words are the ones that are read; the other stores are still written and cleared; the error is told | U |
| EC-SEC-21 | A stored version, draft or journal that is damaged or that somebody else made | Refused with a typed error or passed by, in a time that follows its size | U |
| EC-SEC-22 | A comment whose time is none that a calendar has | The comment shows without a time, and the page stays | U |
| EC-SEC-23 | A host with rules for uploads, embedded pages and pasted content | Its rule is asked for each one, with what it needs to decide, and its answer holds | U |
| EC-SEC-24 | Long Markdown: a paragraph with thousands of signs that nothing closes, a long table, many short paragraphs, many editors in one page | Read in a time that follows its length. In a paragraph beyond the limit (some 100 KB without an empty line, with many stray signs) the rest of the stars and low lines stays as written; links, code and every word are read, and the next paragraph is not touched | U |
| EC-SEC-25 | Markdown that is written from a document | It keeps the words of the document apart from its tags, and honest addresses come back as they were | U |
| EC-SEC-26 | A code block that arrives with a language that is no text | It shows without colors | U |

## 22. Dates

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-DAT-01 | All-day vs datetime; DST transitions; time zone of viewer vs author | Date-only = calendar date (no TZ shift); datetime stored UTC ISO, shown in viewer zone | U |
| EC-DAT-02 | Hijri/Persian/Buddhist display calendars; Hijri variants differ by a day | Display via `Intl` calendar; documented variant (`islamic-umalqura` default for `ar-SA`, `islamic-civil` alt) | U |
| EC-DAT-03 | Natural-language parsing: ambiguous ("next Friday", "12/11"), localized month names | Locale-first parsing, preview chip before commit, never auto-guess without preview | U |
| EC-DAT-04 | Invalid/out-of-range dates, year < 1000 | Rejected in picker; loaded invalid → chip shows "Invalid date" + raw value preserved | U |
| EC-DAT-05 | Week start/weekend per locale; RTL calendar grid | `Intl.Locale#getWeekInfo`; grid mirrors (`calendar-locale.spec.ts`). Weekend days are not marked | V |

## 23. Limits & counts

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-LIM-01 | Character limit with IME/emoji/ZWJ/paste truncation | Counts grapheme clusters (`Intl.Segmenter`); IME composition not counted until committed; paste truncated with message & undo | U,E |
| EC-LIM-02 | Word count for Arabic/CJK/Thai | Segmenter-based; matches reference corpus | U |
| EC-LIM-03 | Limits for blocks/depth/tables/columns/uploads | Enforced in commands, paste, import, agent ops; one consistent error code + message | U |
| EC-LIM-04 | Counts exclude/include nodes (code, math, mentions, captions) | Configurable `countOptions`; documented defaults | U |

## 24. Packaging & integration

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-PKG-01 | Duplicate React copies (hooks crash) / duplicate `@satrain/core` / duplicate TipTap | Dev assertions with actionable messages (`SatrainError hint`); `@satrain/react` checks `core.VERSION` major.minor; peer pins | U |
| EC-PKG-02 | ESM/CJS, Jest consumers, Metro `exports`, Vite dedupe, Next `transpilePackages` | ESM-only, documented per tool; check the Vite and Next.js examples locally | L |
| EC-PKG-03 | CSS import order & tree-shaking (`sideEffects`) | CSS files flagged as side effects; layers make order irrelevant | L |
| EC-PKG-04 | Consumer TS strictness (`exactOptionalPropertyTypes`, `isolatedModules`, TS 5.0–7) | `publint`, `attw`, and a strict consumer project typecheck our `.d.mts` | L |
| EC-PKG-05 | Tailwind v3/v4/preflight/hostile resets | Recipes tested via fixture hosts + screenshot | V |
| EC-PKG-06 | A profile editor ships features it never uses (comment = blocks size) | Catalogue injection: `@satrain/core/lean | profiles`; unknown feature in a lean catalogue fails fast with a hint; same schema/data across profiles | U |
| EC-PKG-07 | React profile editors / lean `<Editor>` without a catalogue | `@satrain/react/profiles` bind catalogues; lean `<Editor>` throws an actionable `SatrainError`; context → prop precedence | U |
| EC-PKG-08 | Locales in lean vs full entries | The full entries resolve `locale: "ar"` by name; lean entries carry English only and take a definition (`LOCALES.ar`); an unknown id is English everywhere | U |
| EC-PKG-09 | Engine services per profile | `editor.uploads` / `embeds` / `comments` are built from the factory the enabled features provided; a profile without them gets inert services with the same shape and no implementation code; several media features build one upload plugin | U |
| EC-PKG-10 | Journal, agent, search and sorting in lean editors | The full entries install every service; a lean editor has inert ones (`search.available === false`, agent calls answer `E_UNSUPPORTED`, `blocks.sort` false) and each can be installed (`services`); a `journal` option without the journal service throws `E_FEATURE` with the fix | U |

## 25. React / Next lifecycle

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-RCT-01 | React StrictMode double mount / Fast Refresh / HMR | Create in effect with idempotent adapters; instance survives HMR keyed by `documentKey`; no duplicate listeners/uploads | E |
| EC-RCT-02 | SSR hydration mismatch (locale/date/random) | Deterministic render from props; no `Date.now()/Math.random()` in render; hydration test with `suppressHydrationWarning` forbidden | E |
| EC-RCT-03 | Concurrent rendering/transitions | `useSyncExternalStore` selectors (tear-free); no state in module scope | E |
| EC-RCT-04 | One failing NodeView/feature throws | Error boundary per NodeView: "This block could not be shown" + raw JSON + copy; editor stays usable; `onError` | U,E |
| EC-RCT-05 | Async callbacks after destroy | Guarded by `isDestroyed`; no state updates after unmount | U |
| EC-RCT-06 | `prefers-color-scheme` / `prefers-reduced-motion` change at runtime | Live updates without remount | E |
| EC-RCT-07 | Two editors on one page (page + side-peek) | Independent stores/overlays/keymaps; focus scoped; test mounts 3 editors and interleaves typing | E |
| EC-RCT-08 | `documentKey` change mid-upload / mid-AI-stream / mid-sync | Uploads/AI aborted with events; sync flushed then swapped; no cross-document writes | E |
| EC-RCT-09 | Module-level mutable state anywhere | Local script `check-module-state` + two-editor test | L |
| EC-RCT-10 | An editor opens, also one with a very long page, and one that is gone again at once | Only what the first frame needs is done before it: the place of menus is made in a quiet moment or with the first of them, and the counts read the text once | U |
| EC-RCT-11 | A part that is loaded late (toolbar, menu) is asked for while the rest of the page is there | Only this part waits. Nothing that is shown already goes away for a moment, and the part comes in the frame it is ready | U |

## 26. Database (see `database.md` §7) and 27. AI (see `ai.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-DB-01 | Database deleted/forbidden; field type change; select option removed; formula cycles; concurrent cell edits; 5k-row paste | As specified in `database.md §7` | U,E |
| EC-DB-02 | Keys/pointer inside a database NodeView vs ProseMirror | `stopEvent`/`ignoreMutation` correct; no stolen keystrokes; `Esc`/arrow exits | E |
| EC-DB-03 | The choices of a cell on a phone; a panel of a selected database is open | The list fills the sheet and every row has the same height for a finger; the block has no selection tint under its own panel | E |
| EC-DBX-01 | filters per field type (text folding, numbers, select sets, checkbox, nested groups, removed fields) | As described | U |
| EC-DBX-02 | date filters: calendar days, relative `within` windows from an injected clock, range overlap | As described | U |
| EC-DBX-03 | sorting is stable with empties last; grouping lists every option, duplicates multi-select rows, pages with cursors | As described | U |
| EC-DBX-04 | aggregates ignore empties and never divide by zero; fractional order keys sit between neighbors | As described | U |
| EC-DBX-05 | starter templates only reference existing fields | As described | U |
| EC-DBX-06 | formula parser: precedence, associativity, positioned syntax errors, nesting/size limits | As described | U |
| EC-DBX-07 | formula evaluation: math, text (code points), lists, dates (month clamp), lazy logic, blank-cell semantics | As described | U |
| EC-DBX-08 | formula tooling: field refs, validation with positions, rename rewrite | As described | U |
| EC-DBX-09 | memory adapter: reactive stores, stable snapshots, positioned inserts, moves, formulas feed queries, views, duplicate | As described | U |
| EC-DBX-10 | database undo stack: update/create/delete/move, redo cleared by new edits, bounded to 50 | As described | U |
| EC-DBX-11 | CSV parse: RFC 4180 quotes/newlines/CRLF/BOM, delimiter detection, hostile input limits | As described | U |
| EC-DBX-12 | CSV export round-trips and neutralizes spreadsheet-formula injection | As described | U |
| EC-DBX-13 | CSV import infers field types and converts cells | As described | U |
| EC-DBX-14 | database block: opt-in feature, lossless reference round-trip, hostile ids sanitized, host registry per editor, view state not undoable, event isolation | As described | U |
| EC-DBX-15 | virtual window renders only visible rows + overscan for any scroll/size (property test) | As described | U |
| EC-DBX-16 | grid keyboard navigation follows reading direction, never wraps; tab wraps rows and releases at the ends | As described | U |
| EC-DBX-17 | board move planning: cross-column value rewrite, positions, multi-select swap, checkbox, no-op, keyboard alternatives | As described | U |
| EC-DBX-18 | view edits are pure: sort cycle, visible fields, widths, summaries, overlay filters, group flattening | As described | U |
| EC-DBX-19 | calendar math: month bounds/shift, grid weeks, Hijri months tile, week start | As described | U |
| EC-DBX-20 | calendar event layout: lanes never overlap, open ends, overflow per day | As described | U |
| EC-DBX-21 | rescheduling date cells: shift keeps time of day and duration, resize never inverts | As described | U |
| EC-DBX-22 | chart data: categories, aggregates, date buckets, series, scatter, config fallbacks, nice scales, paths | As described | U |
| EC-DBX-23 | timeline math: x↔day mapping, domain, ticks per zoom, RTL drag distance | As described | U |
| EC-DBX-24 | timeline bar edits: move/resize with separate or range fields never cross | As described | U |
| EC-DBX-25 | AI database source: allow-listed databases only, names/labels as vocabulary, fixable error messages | As described | U |
| EC-DBX-26 | static database HTML (SSR): all views, escaping, <Content databases> fill, row limit | As described | U |
| EC-DBX-27 | performance budgets: 100k-row query/search, 20k formula cells, O(1) windowing | As described | U |
| EC-DBX-28 | relation fields: links to rows of another database, titles, filters, sort/search by title, deleting a linked row, changing the target | Ids stored; titles shown; `hasAny/hasAll/hasNone`; dangling ids pruned on delete; target change clears links | U |
| EC-DBX-29 | rollup fields: aggregates of a related field, broken definitions, cycles between databases, formulas reading rollups | Recomputed when either database changes; `#REF` as a value; cycles terminate; filter/sort/aggregate like numbers/dates | U |
| EC-DBX-30 | relation/rollup in CSV and AI: export shows titles, import skips them, AI schema lists them | No exception, no data invented | U |
| EC-DBX-31 | Time grid math: zone → day/minute, wall time → instant (DST), timed vs all-day split, overlap packing, move/resize | Round-trips to the minute (DST gaps ±1 h), multi-day stays a bar, no overlap inside a column, resize never inverts | U,P |
| EC-DBX-32 | Table column headers drag to reorder the view's fields; a click still sorts; `Alt+Shift+←/→` and the column menu move a column; `Esc` cancels | One view edit (saved or draft per permission), announced; drop line mirrored in RTL; a drag never also leaves the block | E |
| EC-DBX-33 | The "+" bar under the rows: click adds one, drag down adds N (live ghost), drag back removes only EMPTY trailing rows | One history step per gesture (undo restores); `trimBlocked` when the last row has content; grouped views disable trimming | E |
| EC-DBX-34 | The "+" after the last column: a press asks for the name and the type (a blank name takes the type's), drag outward adds several text fields in ONE schema update | Needs `editSchema`; the new column comes into sight; never removes fields (destructive, stays a menu action) | E |
| EC-DBX-35 | `capabilities` option (`reorderRows/Fields/Columns`, `addRows/Fields/Columns`, `createRange`) on `<DatabaseBlocks>` / `<DatabaseView>` | Each switch is ANDed with `adapter.can()` and editability: it can only take an ability away; all off hides every handle | U/E |
| EC-DBX-36 | Axe clean with the new handles, light/dark × LTR/RTL | `role=row` children are cells only (the "+" is a `columnheader`) | E |
| EC-DBX-37 | Board columns reorder by their grip and `Alt+←/→`; `Esc` cancels | Stored as the view's group `order`; the "no value" column stays last | E |
| EC-DBX-38 | Board "Add column" (a select option) | `updateField` through the adapter; hidden without `editSchema` or with `addColumns:false` | E |
| EC-DBX-39 | List rows and gallery cards reorder by dragging (manual order only); the "+" bar adds rows | `planRowMove` neighbors, one undo step; a click still opens the row | U/E |
| EC-DBX-40 | Capabilities off: list rows stay put, no "+" bar | - | E |
| EC-DBX-41 | Calendar: drag across empty days creates an event spanning them (one day stays a plain date); pure builders `dayRangeCell` / `timeRangeCell` | Inclusive, either direction; the new event opens its popover; `Esc` cancels | U/E |
| EC-DBX-42 | Time grid: drag down an empty column creates a timed event for the covered 15-minute slots | Snapped, at least one slot, inside the day, DST-safe in the viewer's zone | U/E |
| EC-DBX-43 | Timeline: the "new item" lane creates an item across days (a click = one day) | Two-field and single-range-field timelines both supported | E |
| EC-DBX-44 | Two-way relations: `relation.reverse` pairs a field with its partner in the target database | Linking either side fills the other; unlinking, deleting rows and undoing a delete keep both in step; a single-link partner displaces the previous owner; backfill when a pairing is created on existing data; deleting a side keeps the partner as a one-way relation | U |
| EC-DBX-45 | Field editor: "Also show on the related database" (+ name) | The partner field appears on the related database, filled from existing links | E |
| EC-DBX-46 | Timeline hour zoom | Timed bars at 40 px/hour on the viewer's wall clock; drag and `Alt+←/→` snap to 15 minutes (one undo step each), edges resize, moves are DST-safe; all-day bars keep whole days | E |
| EC-DBX-47 | Time grid touch drag | A press-and-hold (350 ms) arms the drag and blocks scrolling; a quick swipe still scrolls; verified with synthetic touch events in Chromium only | E |
| EC-DBX-48 | Month calendar touch drag | A press-and-hold (350 ms) arms the drag and blocks scrolling/the long-press menu; a quick swipe still scrolls; `Esc` cancels; Chromium with synthetic touch only | E |
| EC-DBX-49 | Timeline pinch zoom | Two-finger spread/pinch (and Ctrl+wheel) change the zoom one level per gesture step, clamped at hour/year; `touch-action: pan-x pan-y` on the scroller | E |
| EC-DBX-50 | An event's own time zone | `zoneField` names a text field with each row's IANA zone; the grid stays in the view zone and the event shows its home time beside the grid time (DST-correct; nothing shown for invalid/equal zones or all-day dates) | E |
| EC-DBX-51 | A database with no adapter | It works at once and lives in its block (`data`): saved, shared, copied and exported with the document; HTML has a plain table inside, Markdown is a table with a fidelity note; what only a newer version knows stays in it; a broken one is dropped and the reference stays | U |
| EC-DBX-52 | A press on a cell of a selected database block | It moves the focus to that cell at once, and Enter then edits that cell | E |
| EC-DBX-53 | Several cells of a database table | The mouse drags over cells, Shift extends with a press or the arrows; copy gives tab-separated text and an HTML table, cut and Delete empty them, one copied cell fills them all, Ctrl/Cmd-D fills down; each is one undo step; `Esc` lets go of the cells first, then of picked rows, then of the block | U E |
| EC-DBX-54 | A new row in a filtered view | It starts with what the filter asks for ("Status is Done"), so it does not vanish; nothing is guessed for either-or filters and other operators | U |
| EC-DBX-55 | The current cell is scrolled out of sight | It stays in the page and keeps the focus, and the next arrow brings it back into view, sideways too | E |
| EC-DBX-56 | A row opened as a page, and the host has no page for rows | A built-in page opens over the document: every property can be edited, the arrows go through the rows of the view, a deleted row gives way to the next one, `Esc` closes it and the focus is on the row again; edits are undo steps of the database | E |
| EC-DBX-57 | A row or card is dragged | A copy of it stays under the pointer where it was pressed, its place opens where it would land, the others slide, and the copy flies to that place on release; until the new order is saved the open place stays (nothing jumps back and forth) | E |
| EC-DBX-58 | A card of the board, without dragging | Its menu (button, right click, Shift-F10) opens, duplicates and deletes it and sends it to any column | E |
| EC-DBX-59 | A gallery of cards with few and many properties | Each line is as tall as its fullest card, counted and not measured, so a gallery of thousands of cards scrolls without jumps | U |
| EC-DBX-60 | A list that is too narrow for all properties | A property is shown whole or not at all, in the order of the view; the page of the row has them all | U |
| EC-DBX-61 | A date that is typed | Read in the order of the language, with month names, today and tomorrow, 12-hour and 24-hour times and Arabic digits; what cannot be read is marked and stays; `Esc` changes nothing; a press beside it takes what is there; on a phone the month comes without the keyboard | U+E |
| EC-DBX-62 | Colors of events, bars and charts | They are the colors of the options of the first select field, of the chosen one, or none; a chart takes them only while they tell its parts apart | U |
| EC-DBX-64 | The order of the fields of a view | Dragged or moved with Alt+Arrow in the fields panel, also for boards and lists; a field that is switched off and on again comes back to its place | U+E |
| EC-DBX-65 | The first filter or sort of a view | The tool asks for the field first and goes straight to its value; text is searched (contains); the panel closes with the last condition | E |
| EC-DBX-66 | New in any view | One row, shown, with the caret in its name: today or the first day in view (calendar), today or the middle of what is shown (timeline), the first column (board), its page (chart, or a search it does not match). A key held or pressed again before it is there makes no second row | E |
| EC-DBX-67 | A drop, an undo or a deletion takes the focused element out of the page | The focus goes to the same row, event, bar or column in its new place, or to a neighbor when it is gone; undo and redo work at once | E |
| EC-DBX-68 | Esc while a name is typed in the table | One step at a time: the cell, then the block in the page; Enter goes back into the same cell | E |
| EC-DBX-69 | Typing in a cell, on a card, in a line of the list | One ring, around the cell, the card or the line; a name in the other script stands where names stand, also while it is typed | E |
| EC-DBX-70 | A filter condition with no value yet | Not counted, no chip, not an unsaved change; it is gone when the panel closes | E |
| EC-DBX-71 | A sum whose column is out of view | It stands at the start with the name of its column until its number is in view, then under its own column | E |
| EC-DBX-72 | A finger rests on a card while the page is busy | The times of the events decide, not the late timer: it drags | U |
| EC-DBX-73 | A second finger, or a late move of the finger before, during a drag | Only the finger that started the drag moves or ends it, also when a picture is resized | U |
| EC-DBX-74 | The store refuses a change (no network, no permission on the server) | What was typed, moved or deleted stays as the person left it; one line says how many changes are not saved, with Retry and Discard. The network coming back tries again by itself, closing the page asks first. Several changes of one step are all taken back or all saved, and an undo that fails is still there | U+E |
| EC-DBX-75 | A slow store | Words, drops, widths and deletions are shown from the moment they are made; nothing jumps back while the store answers, and a dropped card lands at once | U+E |
| EC-DBX-76 | A database that is loading, does not load, or has no rows | Bars in the shape of the view after a moment; a line with Retry when `adapter.failed` says so, over rows that are there; every view of an empty database takes its first row | E |
| EC-DBX-77 | A plain `<Editor>` that nobody gave a database | `/board` works at once and the rows are in the document. Its code is fetched when one is picked or opened, never before; what is typed meanwhile is the name; undo and redo keep name and rows. No network: said in the block, filled when it is back. Code that cannot be had: the block says to reload. A page with its own `<DatabaseBlocks>` has one slash item and one set of views | E |
| EC-DBX-78 | A finger rests and drags while the page is busy (a long task, a slow phone) | The drag is made. The browser gave up asking such a page whether a touch scrolls it and ends the pointer; the touch events of the finger take over. Whether the finger rested is judged by the times of its events, not by when the timer ran. A touch the system ends still cancels | U, E |
| EC-DBX-79 | The wheel or a finger over the text or over a database | The page scrolls. `overscroll-behavior: contain` holds a turn even in a box that has nothing to scroll, so nothing in the page flow uses it for up and down; a table scrolls its own rows first, then the page | E |
| EC-DBX-80 | Cells of every type are copied and pasted, in the same table, in another one, from a spreadsheet or from a file | Between two databases of the editor each value arrives exactly as it was (choices by name and color, people, files, times). Text from elsewhere is read by one reader for paste, import and a changed field type: money, percent, grouped numbers, dates, ranges; a phone number stays text. One paste is one step to undo | U+E |
| EC-DBX-81 | Numbers written the way of another country (`1.234,5`, `1 234,5`, `١٬٢٣٤٫٥`) | Read by the marks of the whole column first, then by those of the language; a value that fits no reading is left out and counted, never guessed | U |
| EC-DBX-82 | Pasted text that is a new choice, or that does not fit the column | A new choice joins the list with the paste. What fits no column is said once: how many cells were left as they were | U+E |
| EC-DBX-83 | A box pressed twice, stars, a percent, people that are only looked at | The box ends where it began; the first press takes the cell and the second gives the stars, which do not move; 10 percent is written and shown as 10; leaving the list of people changes nothing | E |
| EC-DBX-84 | Files in a cell: picked, dropped, pasted, by a link, several at once | They keep the order they were picked in, show their progress, can be tried again or removed, and finish when the panel is closed. A picture that cannot be loaded shows a file icon | E |
| EC-DBX-85 | An item of the calendar or the timeline is moved or resized, also by a few pixels and by finger; a finger swipes over one | Moving and resizing never open the item, however late the click of the finger comes. The ends give way to a finger at once; the item itself moves after a short rest, and a swipe over it scrolls | E |
| EC-DBX-86 | A thumb scrolls and starts on a row handle, on the button of a card, or on a "+" bar of a table | It scrolls and changes nothing. A finger that rested first moves the row or the card, or adds as many rows and columns as it drags | E |
| EC-DBX-87 | A database only a little taller than its limit; an open list at its end | Up to 960 px of rows are shown whole, so nothing stops a turn after a few pixels (`--satrain-database-height` still limits it). A wheel turned over an open list, menu, panel or dialog never moves the page under it: not at its end, not where everything fits, not over its field | E |
| EC-DBX-88 | Amounts, phone numbers and addresses in a right-to-left language | Each reads from the left inside itself, on every surface; the minus and the currency stand on one side in every row and the digits line up; an address is cut at its end, never at its host | E |
| EC-DBX-89 | Typing right after "New" while the store is slow | In every view the letters wait and go into the name of the new row; Esc drops them; a held key makes no second row | E |
| EC-DBX-90 | A drag of a card, a row or an event is canceled with `Esc` and the button is released later | The release opens nothing; the next click opens it |
| EC-DBX-91 | A link, an email or a phone number under a finger | The tap opens the field to write, with its start in sight; a button beside it follows the link. A mouse still follows the link itself. Stars are 24 px apart by finger | E |
| EC-DBX-92 | Filter, sort and group by what a value means | A share is filtered as it is read (50, not 0.5); people are picked from a list; groups stand in the order of their values, choices in the order of their list; a day is the day the cell names in every time zone | U, E |
| EC-DBX-93 | A debt in a currency with Arabic letters, or the riyal sign | The minus stands at the digits, the currency to their left, decimals line up; copied text keeps the minus at the digits and is read back | U, E |
| EC-DBX-94 | An upload fails while the list of files is open | Told once, in the list; by a notice only when the list is closed; a screen reader hears it in both cases | E |
| EC-DBX-95 | A board grouped by people, a number, stars, a date or text | Every field but files makes columns; a dragged card gets the value of its column and keeps its other people and its time of day; columns of a result or of the name take no other cards | U, E |
| EC-DBX-96 | A table of thousands of rows whose adapter holds them all (memory, the document) | Every row is there at once: the scroll bar is true, Command or Ctrl with an arrow goes to the real edge; other adapters are asked for twice as many rows each time | E |
| EC-DBX-97 | A group headed by a long address or a whole sentence (table, board, timeline) | One line with an ellipsis, the count stays in sight, a folded column is no wider than an open one | E |
| EC-DBX-98 | A finger on the header, the menu of a column, the sum, New and the names of the views | Each takes a press 44 px high, the line of the grid included | E |
| EC-DBX-99 | A column of a table is dragged, by mouse or finger, also past the edge of its area | The whole column follows the pointer, the ones it passes slide aside, it settles in its place; `Esc` puts everything back; no cell is drawn twice and no row renders again | E |
| EC-DBX-100 | An item of the month is dragged to another day | A copy of it stays under the pointer in its own color, flies to the new day when it is let go, back to the old one with `Esc` | E |
| EC-DBX-101 | A date with an end | What both ends share is said once (`Mar 11, 2026, 1:00 – 3:00 PM`, `Mar 11 – 14, 2026`), in every language, and pasted text of that form is read back as the same range | U |
| EC-DBX-102 | One row of thousands is changed, or a card is carried over a full board | Formulas are computed again for the changed row only (all of them where another database or the time has a say), and only cards that differ are drawn again | U |
| EC-DBX-103 | A database with English names in an Arabic page, or the other way round | A name reads in its own order ("Late?", "Set up the …") and is cut at its own end; it stands at the side of the column where all names stand | E |
| EC-DBX-104 | A header is pressed again and again without moving the mouse, also after `Esc` | Up, down, off; "Reset" and "Save to view" stand at the end of the line of view names, so the header stays under the pointer; a selected block takes the first press | E |
| EC-DBX-105 | A formula is written | It is tried on the rows at every letter: an example or what is wrong, in the language of the page; the kind of result follows the formula until somebody picks one; "Save" stays in sight | U/E |
| EC-DBX-106 | A new relation where there is one other database, a new rollup where there is one relation | That one is already chosen | E |
| EC-DBX-107 | What looks empty: a check box nobody touched, a rating stored as 0, a formula with an error | An untouched box sorts with the unchecked ones; no stars is no rating for sort, filter, group and sums; errors come after the values and before nothing, in both directions | U |
| EC-DBX-108 | Names are typed one after the other in a sorted table, on a phone (Return) or with keys, while the store is slow | Each word stands in the row it was typed for; Return opens the next cell of the order as it is seen, never one further; both directions | E |
| EC-DBX-109 | Rows are sorted, added or taken away while a cell is current, open or part of a range | The cell and the range stay with their rows; a range whose rows are no longer side by side becomes its one cell | U/E |
| EC-DBX-110 | Names of linked rows in the other script, longer than their cell | They are cut at their end, not at their beginning, also in a static page | E |
| EC-DBX-111 | A linked row gets a new name, or the question for its name fails | The new name is shown wherever the row is linked; a failed question is asked again; many are asked for together, and a late answer never replaces a newer one | U |
| EC-DBX-112 | A group, a bar or a line of a chart without a value, a check box that is off, a choice nobody made | Words in the language of the page (`No Team`, `Not Checked`, `Pick`), the same in the view, the chart, its file and a static page; no dash, no arrow | U |
| EC-DBX-113 | `Alt`+Right and Left on the edge of a column, an event of the month or the week, a bar of the timeline, in Arabic | Right is wider or later, Left is narrower or earlier, the same as in English: these keys change a value. Keys that go from place to place go by sight | E |
| EC-DBX-114 | An option, a day and a number beside each other in a row, a card or a line of the list | Their words stand on one line, on a phone and on a wide screen | E |
| EC-DBX-115 | The choices or the month of a cell are open, beside it or in the sheet of a phone | The cell is marked until they close, so it is clear what the choice is for | E |
| EC-DBX-116 | The menu of a field in the sheet of a phone, with the editor's icons and those of the fields | All icons have one size, so the words of all entries begin in one line | E |
| EC-DBX-117 | The head of a number field on a phone, where the arrow of the menu always shows | The picture of the field keeps clear of the arrow | E |
| EC-DBX-118 | Undo pressed while the store is still saving a change, twice in a row, or after rows were added by a drag with nothing focused | It waits for the change and takes back exactly that one; rows added by a drag have the focus, so undo works at once | U + E |
| EC-DBX-119 | `Esc` right after New, before the new row is there | The name opens and closes again, the focus stays in the database and undo takes the row back | E |
| EC-DBX-120 | `Esc` while a name is written in a table, board, list or gallery | What was typed is dropped, and the focus stays on that row | E |
| EC-DBX-121 | A chart of a few rows, or of whole numbers | The axis counts in whole numbers: no 0.2 or half of a row | U |
| EC-DBX-122 | A form that is longer than the sheet of a phone | Its buttons stay at the bottom edge, and nothing of the form shows below them | E |
| EC-DBX-123 | Letters, `Esc` and undo pressed one after another before the name of a new row can be written | They count in that order: the name opens and closes, then undo takes the row back | E |
| EC-DBX-124 | The shortcuts of a database and the digits of a rating on an Arabic keyboard | Ctrl+Z, Ctrl+Y, Ctrl+D and Ctrl+A go by the key where it types no Latin letter; `٣` gives three stars like `3` | U,E |
| EC-DBX-125 | A CSV with several options or files in a cell, whose names have commas, semicolons or brackets | The most parts that are an option together are one option ("Riyadh, KSA"); a file keeps its whole name and address | U |
| EC-DBX-126 | A search in a board, calendar or timeline whose match lies past the edge, in another month or on another day | The view goes to the match once for each text; the page stays, and the focus stays in the search field | E |
| EC-DBX-127 | A timeline scrolled until today lies under the names of the rows | The names cover the line of today, in both directions | E |
| EC-DBX-128 | A cell at the lower edge of a phone's screen is edited in a sheet | The page or the table moves so that the cell stands above the sheet | E |
| EC-DBX-129 | The dialog of a field | Name and choices have one height; a choice that was not made is quiet; a formula grows with what is written, up to 14 lines, and scrolls from there | E |
| EC-DBX-130 | A row is as narrow as its number | The number of a row is never cut: the first column has room for it | U |
| EC-DBX-131 | A scatter chart of fields without a size | It takes two fields it can measure, and says so when there are none | U |
| EC-DBX-132 | A column of days in a language that writes them long (`28 de dez. de 2026`) | The column nobody has resized has room for the whole day | U |
| EC-DBX-133 | A table of 100,000 rows with a summary row is scrolled | The sums are kept: they are worked out again only for other rows, summaries, formulas or another language | U |
| EC-DBX-134 | Copy, cut and paste with a cell in focus where the browser sends them to the selected text of the page (Firefox) | The cells are copied, cut or pasted, once; the text around the database does not get them | U,E |
| EC-DBX-135 | A card of the gallery is dragged past others, back again and let go in a hurry | The card in the air looks as it did on the ground; the others set off gently, bend into the new direction without a stop and come to rest; the card lands in its place, never beside it; with less motion everything is simply there | U,E |
| EC-DBX-136 | The pointer is over a column of the board | The grip shows between the name and the "+", in room of its own: not over the color of the column, its name or its edge | E |
| EC-DBX-137 | A choice of any color on a card in an orange or a yellow column: its dot has its own color, not the one of the column | The grip shows between the name and the "+", in room of its own: not over the color of the column, its name or its edge | E |
| EC-DBX-63 | Picking rows with a finger | Starts from the row's menu; the boxes then take the place of the handles | E |
| EC-DBE-01 | table is an accessible grid: arrows, Enter edit/commit, database undo (not the page's) | As described | E |
| EC-DBE-02 | typing starts editing, Escape cancels, Delete clears, Space toggles checkbox | As described | E |
| EC-DBE-03 | header sort, filter popover and search narrow the rows; unsaved-view bar and reset | As described | E |
| EC-DBE-04 | select cells open a picker; options can be created on the fly | As described | E |
| EC-DBE-05 | add / duplicate / delete rows from the row menu; delete is undoable | As described | E |
| EC-DBE-06 | board moves cards by drag, Alt+Arrow keys and the Move to menu; one undo step per move | As described | E |
| EC-DBE-07 | Esc leaves the block (node selection), Enter enters it; page typing unaffected | As described | E |
| EC-DBE-08 | 100,000 rows: only visible rows in the DOM; last row reachable | As described | E |
| EC-DBE-09 | slash menu creates databases through the adapter | As described | E |
| EC-DBE-10 | axe-clean table and board, light/dark × LTR/RTL | As described | E |
| EC-DBE-11 | calendar: events on their days, month navigation, drag to reschedule, Alt+Arrow, add on a day, +N more | As described | E |
| EC-DBE-12 | calendar systems (Hijri grid), week start, week and day modes | As described | E |
| EC-DBE-13 | timeline: bars, zoom levels, drag move/resize, keyboard editing, today line | As described | E |
| EC-DBE-14 | chart: every kind renders SVG with titles; data table; field changes | As described | E |
| EC-DBE-15 | chart CSV export downloads | As described | E |
| EC-DBE-16 | a11y: calendar, timeline, chart axe-clean light/dark × LTR/RTL | As described | E |
| EC-DBE-17 | formula editor: validation, inserts, results in the table | As described | E |
| EC-DBE-18 | scrolling 100k rows stays within the frame budget | As described | E |
| EC-DBE-19 | pictures of every view | As described | E |
| EC-DBE-20 | relation / rollup: titles as chips, picker links a row, rollup follows, rollups read-only | No ids shown; rollup recomputed across databases; undo restores | E |
| EC-DBE-21 | relation / rollup in Arabic and in the dark theme | RTL layout, chips readable | V |
| EC-DBE-22 | time grid: timed events at their time, overlaps share the width, all-day events in the row above, "now" line | 48 px per hour, cluster columns, date-only stays a bar | E |
| EC-DBE-23 | time grid keyboard: `Alt+↑/↓` 15 min, `Alt+Shift+↑/↓` resize, `Alt+←/→` day, undo | Focus survives each update and each undo (the element is re-created) | E |
| EC-DBE-24 | time grid pointer: drag (snapped), across days, resize edge, `Esc` cancels, click opens | `Esc` cancels only the gesture (not the block); no accidental move on click | E |
| EC-DBE-25 | time grid: click an empty slot adds a row at that half hour | New row at that time, editor opens | E |
| EC-DBE-26 | time grid: axe clean, light/dark × en/ar | RTL mirrors gutter and columns | E,V |
| EC-DBE-27 | timed moves across a DST change keep the wall-clock time | `moveTimed(value, minutes, days, zone)`: 09:00 stays 09:00 (23 or 25 absolute hours later), minutes carry into the next day, no zone = absolute shift (headless) | U |
| EC-DBE-28 | time grid on a phone, 390 and 320 px, with events on top of each other | A title shows as many whole lines as fit above the next card and inside its own; no line is cut through; the number of a day is one line | E |
| EC-AI-01 | Ghost text: typing during request, IME, accept/dismiss races, RTL placement | Abort on any change; never while composing; ghost not in doc; logical end in RTL | E |
| EC-AI-02 | Streaming markdown with partial fences/tables/lists/emphasis & random chunking | Same final blocks regardless of chunking; preview never throws | P |
| EC-AI-03 | Agent edits while user types / target block deleted / stale hash | ID-based ops; typed errors back to the model; `baseHash` precondition | U,E |
| EC-AI-04 | OpenRouter framing: keep-alive comments, `[DONE]`, mid-stream error, split UTF-8, multi-tool deltas | Provider handles all (mock SSE tests) | U |
| EC-AI-05 | Rate limit/quota/abort/network drop | Typed error → localized UI; partial output preserved; retry with `retryAfter` | U |
| EC-AI-06 | A field that asks for a few lines (a goal, a request) | It is as tall as its lines, its example is not cut, and it grows | E |
| EC-AI-08 | The agent is asked for in an editor that fills the window | Its panel stands whole at the top of the page, below the toolbar. It is not pressed into the strip above the editor, and the air on both sides of its field is the same | E |
| EC-AI-07 | Enter pressed again while AI writes; the answer is there; every word of it is new | While it writes Enter does nothing; then the focus is on Replace (or Insert, Retry, Done), unless the person went elsewhere. New words are shown plain, the old ones are marked in the page | E |
| EC-AI-09 | The answer is there and the person wants it a little different | A wish in the same panel (shorter, in French); the model sees its answer and the wish; the old answer stays pale until the first new word | U |
| EC-AI-10 | A long answer grows while it is read | New words fade in, finished blocks are not drawn again, the panel stays under the words and does not jump, and who scrolled back is left there | U,E |
| EC-AI-11 | A selection holds what Markdown has no words for: a mention, a picture with its size, a table with merged cells | The model gets a mark for it and the thing itself comes back. A picture whose mark was forgotten is not lost, and a mark that was made up is not written | U |
| EC-AI-12 | The selection begins in the middle of a block, ends in another one, or is part of a list, a column, a table or code; the answer is of another kind | Only the range changes. Nothing empty is left behind, items stay items, code stays code. Tried with random ranges and answers | U,P |
| EC-AI-13 | The words that are rewritten have colors, underlines or comments, and their blocks an alignment | Words that stay keep them, words that take their place get them; blocks of the same kind keep their id and alignment | U |
| EC-AI-14 | A model does not know how this editor writes a toggle or columns | The prompt shows an example of every block that is on, and names what cannot be written; every example is read back in a test | U |
| EC-AI-15 | The answer comes with a greeting, in a fence, in quotation marks, with HTML or with the marks of the document | They are taken off, also while the answer is still coming. What belongs to the text stays, and so does code | U |
| EC-AI-16 | An action wants data, and the model answers with something else | The answer is checked against the schema and asked for once more with the reasons; then it is an error, and the app never sees it | U |
| EC-AI-17 | An app has its own rules and facts, an action of the app only says what to do | Rules go to the system prompt, facts are data in their own place; the selection with its formatting, the caret and the rules for the answer are always there. Facts that cannot be loaded are an error, and nothing is sent | U |
| EC-AI-18 | A word the policy hides is in the selection | The model never sees it, and it is back in the page afterwards. Where that cannot be done the answer can only go below the text | U |
| EC-AI-19 | AI is opened from the toolbar of the selection, the `/` menu or the keys | It is the same field each time. The words it is about stay marked while the field has the focus, typing finds an action or asks in own words | U,E |
| EC-AI-20 | The agent goes on while a proposed change waits for an answer | New steps and the last word are written under the changes, so Accept and Reject stay under the finger | E |
| EC-AI-21 | Enter is still held from the question when the answer comes | The repeats of the key do not press the answer's button; the next press does | E |
| EC-AIX-01 | streams text deltas, usage and finish in the typed protocol | As described | U |
| EC-AIX-02 | multi-tool-call deltas are accumulated by index and emitted once, parsed | As described | U |
| EC-AIX-03 | a mid-stream error chunk ends the stream with a typed error (partial text kept) | As described | U |
| EC-AIX-04 | HTTP failures map to typed codes (retryAfterMs when given) | As described | U |
| EC-AIX-14 | query_database / describe_database: read-only, capped, redacted, errors as values | As described | U |
| EC-AIX-05 | aborting cancels the fetch and ends with finish:aborted (no error) | As described | U |
| EC-AIX-06 | the key can never be in the client: an endpoint at openrouter.ai is refused, auth is the user's token only | As described | U |
| EC-AIX-07 | injects the key server-side, strips client auth, forwards only whitelisted fields, streams SSE back | As described | U |
| EC-AIX-08 | refuses: unauthenticated 401, wrong method 405, model not allowed 403 (incl. fallbacks), bad body 400, too large 413 | As described | U |
| EC-AIX-09 | rate limit per user with Retry-After; the window slides | As described | U |
| EC-AIX-10 | several applyOperations calls with history:'join' undo as ONE step | As described | U |
| EC-AIX-11 | streaming markdown preview | As described | U |
| EC-AIX-12 | context builder | As described | U |
| EC-AIX-13 | review mode: edits are staged, the document is unchanged until accepted; accept-all is ONE undo step | As described | U |
| EC-AIX-14 | autoApply: edits apply immediately, attributed to the agent, one undo step for the whole run | As described | U |
| EC-AIX-15 | destructive tools need confirmation under autoApply (refused without it); in review mode they are just queued | As described | U |
| EC-AIX-16 | limits: maxToolCalls and maxEdits stop the run; maxTurns ends a looping model | As described | U |
| EC-AIX-17 | abort stops the run at once; edits already applied stay and undo as one step | As described | U |
| EC-AIX-18 | prompt injection: document text is framed as data, tool results are returned verbatim as data | As described | U |
| EC-AIX-19 | ghost text | As described | U |
| EC-AIX-20 | a single paragraph replaces text IN PLACE (block type and id stay); one undo step | As described | U |
| EC-AIX-21 | ghost controller | As described | U |
| EC-AIX-22 | cost control: min chars, per-minute cap, per-session cap, LRU cache for the same prefix | As described | U |
| EC-AIX-23 | privacy: the AI switch, the policy and beforeAI each stop the request | As described | U |
| EC-AIX-24 | agent compliance | As described | U |
| EC-AIX-25 | actions follow the selection: a caret offers page actions, a range offers text actions | As described | U |
| EC-AIX-26 | streams into the session, NEVER into the document; replace commits one undo step with a diff | As described | U |
| EC-AIX-27 | a conflicting edit under the selection refuses `replace` (E_CONFLICT) instead of overwriting | As described | U |
| EC-AIX-28 | `<AIAssistant>` as a child of `<Editor toolbar>`, and with a button of the host's own | Its button stands at the end of the toolbar, once. It comes back with the toolbar | E |
| EC-AIX-34 | An agent sends operations of the wrong shape (no position, a string for the blocks, no type, nothing at all) | A report with a typed error, never an exception; the page stays whole | U |
| EC-AIX-35 | An agent, or a tool of the host, wants to know whether an operation would work | `dryRun`: the report of what would happen, and the page does not change | U |
| EC-AIX-36 | The model proposes a change to a block that is not there, or replaces words that are not there | It hears so at once and can correct itself; the person is not asked about a change that cannot be made | U |
| EC-AIX-37 | Many requests to the proxy at the same moment, and a body whose length is not told | They count like the same requests in a row; reading stops at the limit | U |
| EC-AIX-38 | What a model writes into the arguments of a tool, and what a document says to the model | The tool stays the tool, with its question before it deletes; the words stay in the place for data | U |
| EC-AIX-39 | An answer that is not accepted yet has a picture from an address the document does not know | The preview shows a link with its words and loads nothing; the picture comes when it is accepted | U |
| EC-AIX-40 | Your server adds fields of OpenRouter to a request (`extraBody`) | They win over what the browser sent; the model, the messages, the stream and the limit of tokens stay | U |
| EC-AIX-41 | OpenRouter refuses a request or cannot be reached | `onUpstreamError` tells the server why; the browser gets the status and nothing else | U |
| EC-AIX-42 | A fallback model answers instead of the one that was asked | `usage` names the model that answered | U |
| EC-AIX-43 | A model proposes a change again that waits already, or one that changes nothing | One card, not two; the model hears that the change waits, or that the block is like this already | U |
| EC-AIX-44 | A model changes its mind about a block, or proposes again what the person refused | The newer change takes the place of the older one; what was refused is not asked again | U |
| EC-AIX-45 | A model puts the words of the page back, or changes words that are still to come | The waiting change goes away; the change of the new words waits behind them | U |
| EC-AIX-46 | An operation leads to the same page | No change and no undo step | U |
| EC-AIX-47 | A small model goes on in another language in the middle of an Arabic sentence | The suggestion is dropped; a name in Latin letters is fine | U |
| EC-AIX-48 | The first of several models is busy, or says nothing for a long time | The next one answers; the slow one is not asked first for a minute; the last one has all the time it needs | U |
| EC-AIX-49 | An old Arabic word stands right before the new one in a comparison | Their letters do not join | E |

## 28. Search & replace (`search.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-FND-01 | Match spans bold/italic/link/comment mark boundaries | Single match; highlight continuous; replace keeps first character's marks | U,E |
| EC-FND-02 | Match across a hard break (`one<br>two`) | Literal `one two`/`one\ntwo` both match (`softBreakAsSpace`); regex `\n` matches | U |
| EC-FND-03 | Matches never cross block boundaries | Default: none; `multiBlock` regex mode reports matches but refuses structure-changing replace with a message | U |
| EC-FND-04 | Diacritics: `cafe` ⇄ `café` ⇄ `CAFÉ`; Hebrew niqqud | All match when `ignoreDiacritics` (default); exact mode distinguishes | U |
| EC-FND-05 | Arabic: tashkeel (`مُحَمَّد`), alef variants (`أ إ آ ا`), `ى/ي`, `ک/ك`, `ی/ي`, tatweel | Match under `arabicFolding` standard; `ة/ه` only under `loose`; replacement preserves the matched text's surrounding characters | U |
| EC-FND-06 | Whole word in Arabic, CJK, Thai, hyphenated words, apostrophes (`don't`), digits | Uses `Intl.Segmenter` words (not `\b`); `عالم` does **not** match inside `بالعالم`; CJK/Thai default to non-whole-word | U |
| EC-FND-07 | Grapheme clusters & emoji (ZWJ families, flags, skin tones, combining marks) | Matches never split a grapheme; searching a base letter doesn't match inside a combined cluster unless `ignoreDiacritics` | U |
| EC-FND-08 | Folding changes string length (ß→ss, ﬁ→fi, Arabic ligature forms) | Highlights/replacements map back through `normMap` to exact original ranges; no off-by-one on any index | U,P |
| EC-FND-09 | Regex: unsupported constructs (back-references, look-around) | `E_REGEX_UNSUPPORTED` with the construct named; no freeze; optional `unsafeNativeRegex` opt-in with time-slicing | U |
| EC-FND-10 | Catastrophic patterns (`(a+)+$`, `(.*)*x`) on long lines | Linear-time (RE2); completes within budget; UI stays responsive (ReDoS corpus) | P,B |
| EC-FND-11 | Empty-width/zero-length matches (`^`, `$`, `\b`, `a*`) | Ignored for highlight/replace-all (never infinite loops); counted as 0; message "pattern matches empty text" | U |
| EC-FND-12 | Replacement templates: `$1`, `$&`, `$<name>`, `$$`, `\n`, unknown group | Correct substitution; unknown group → error before applying anything | U |
| EC-FND-13 | Preserve case (UPPER / Capitalized / lower), mixed scripts, Turkish `İ/ı` | As specified; no-op for caseless scripts; locale-aware | U |
| EC-FND-14 | Doc changes between search and replace (typing, remote edit, AI) | Replace re-scans first; never edits a stale range; one-replace advances correctly | U,E |
| EC-FND-15 | Replace-all: 10k matches / 50k blocks | **One transaction, one undo step**, ≤ 400 ms; selection after last replacement; ids/schema valid | E,B |
| EC-FND-16 | Replace-all that would exceed `limits.characters` | Refuses as a whole, with a message | U |
| EC-FND-17 | Matches overlapping atoms (mention/emoji/math inline), locked blocks, read-only regions | Skipped and reported with reasons; others applied | U |
| EC-FND-18 | Matches inside closed toggles / collapsed sections / nested islands | Counted; navigating opens/mounts them; replace works (island via its own editor transaction, one undo step each, grouped in a replace-all report) | E |
| EC-FND-19 | Code blocks, captions, table cells, headings, list items | Included per scope options; replacement keeps structure; table-cell replace never changes spans | U,E |
| EC-FND-20 | Scope: selection, block, subtree; selection changes while the find bar is open | "In selection" captured at activation (stable range) and remapped; changing selection doesn't silently widen scope | E |
| EC-FND-21 | Navigation wrap-around, current index after edits, current match destroyed | Wraps with announcement; current moves to nearest surviving match; never points at a stale range | U,E |
| EC-FND-22 | Typing in the editor while a session is active | Incremental refresh of only changed textblocks; no full rescan per keystroke (budget ≤ 2 ms @50k blocks); highlights stay aligned | B |
| EC-FND-23 | 100k+ matches | `truncated` flag, "100,000+" count; highlights limited to viewport window; navigation still works via index | E,B |
| EC-FND-24 | Collab: remote edits during an active session; concurrent replace-all | Decorations mapped; counts update; replace-all atomic locally; convergence fuzz includes replace-all ops | P |
| EC-FND-25 | `readOnly`/`commentOnly`/`checkOnly` | Find works; replace UI disabled with explanation | E |
| EC-FND-26 | Find bar open/close focus & selection; `Esc` keeps current match selected | Focus returns to the editor with the match selected; closing clears decorations | E |
| EC-FND-27 | `Mod-f` with selection prefill (multi-line, very long, containing markup) | Prefills single-line, ≤ 200 chars; multi-line selection triggers "in selection" instead | E |
| EC-FND-28 | Shortcut policy `override/native/both`; native Ctrl+F in a contained large doc | Documented; native cannot see hidden/closed content → override recommended; tested that override doesn't break browser find outside the editor | E |
| EC-FND-29 | Mobile: sheet above keyboard, tiny viewport, RTL, IME input in the query field | Layout correct; composition doesn't trigger searches mid-composition; debounce respects `compositionend` | M,E |
| EC-FND-30 | Search history privacy / per-user namespace / `ephemeral` | Not persisted when `ephemeral`; namespaced by user | U |
| EC-FND-31 | `toSearchText` consistency with client folding | Server (Convex) and client agree on normalization (shared code + golden vectors) | U |
| EC-FND-32 | Deep link `#blockId?hl=term` | Scrolls, flashes, starts a read-only-safe find session; unknown block → message | E |
| EC-FND-33 | Search in documents with unknown/preserved blocks (`unknownBlock`) | Ignored for matches (raw JSON not searched); never altered by replace | U |
| EC-FND-34 | Index memory & lifetime | Built lazily; ≤ 1.25× text size; dropped after idle; no retention after `destroy` (leak test) | B |
| EC-FND-35 | Replace across marks where first char has `code`/`link`/`comment` marks | Marks inherited per policy (`first`); `comment` mark never duplicated onto the replacement unless the match fully covered it | U |

## 29. Behaviors: keys, pointer, touch, selection (`behaviors.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-BHV-01 | Key resolution order with overlay open + modal context (code) + global shortcut | Overlay wins; then modal; then global; `explainKey` reports the winning stage | U,E |
| EC-BHV-02 | `Esc` ladder: overlay → block select → parent → clear; during drag; during IME | Exactly per `behaviors.md §2.2`; never loses text; IME `Esc` cancels composition only | E |
| EC-BHV-03 | Staged `Mod-a` in paragraph / cell / code / list / callout / nested editor | text → container → document; in island selects child content first | E |
| EC-BHV-04 | Expand/contract selection (`Mod-Alt-Shift-←/→`) over Arabic/CJK/emoji text | grapheme → word → sentence → block via `Intl.Segmenter`; contract reverses exactly | U,E |
| EC-BHV-05 | Enter inheritance: dir/align/indent/line-height inherited; block colors not; marks carry except link/comment/code | As specified, including at heading end/middle/start | U |
| EC-BHV-06 | List `Enter` at end of item **with children** (`firstChild` vs `sibling`) | New first child by default; `sibling` option; no children lost; undo exact | U |
| EC-BHV-07 | Backspace "convert before merge" for heading/list/quote/callout/task | First press converts/lifts; second merges; atoms/isolating containers are selected first | U,E |
| EC-BHV-08 | Delete/Backspace on inline atoms (mention/emoji/date/math) and at link/code boundaries | Whole atom removed in one press; marks boundary behavior per table | U |
| EC-BHV-09 | Tab/Shift-Tab in list at depth limit, first item, table last cell, code selection, paragraph indent | No-op + announcement / add row / indent lines / indent attr, per context table | E |
| EC-BHV-10 | `Mod-Enter` per context (task toggle, toggle open, code exit, callout exit, paragraph new block, chat send) | As specified; in IME composition ignored | E |
| EC-BHV-11 | Click below last block / in margins / on gutter / between blocks / on atom frame | Caret/gap/NodeSelection per `hitTest` kinds; never lands inside hidden content | E |
| EC-BHV-12 | Double-click word selection in Arabic/Hebrew/Thai/CJK/mixed text and URLs | Matches `Intl.Segmenter` for the block `lang`; selects whole URL/email token | E |
| EC-BHV-13 | Triple-click in paragraph, list item, table cell, heading, caption | Selects the block's text only | E |
| EC-BHV-14 | Rubber-band block selection from the page margin (incl. RTL margin) with autoscroll | Selects intersecting blocks; Shift adds; `Esc` clears; no text selection artifacts | E |
| EC-BHV-15 | Right-click inside/outside selection; on link, image, misspelt word, table cell | Selection preserved when inside; caret placed otherwise; context menu/native menu as configured; never clears CellSelection | E |
| EC-BHV-16 | Hover handle hysteresis: fast diagonal moves, gutter corridor, nested blocks | Handle doesn't flicker or disappear while traveling to it; hides on typing/drag/composition | E |
| EC-BHV-17 | Mousedown on toolbar/menu must not blur the editor; inputs in popovers do | Selection preserved; `focusWithin` true; no blur-triggered saves | E |
| EC-BHV-18 | Outside click with portals/Shadow DOM/iframes/another editor | Uses `composedPath`; closes only own overlays | E |
| EC-BHV-19 | Touch long-press on handle vs scroll vs native selection; moving before 250 ms | Scroll wins when moved > 8 px early; drag only after hold; native selection untouched on content | M,E |
| EC-BHV-20 | Goal column across atoms/gaps/tables/empty blocks | Vertical navigation returns to the original x on the next text line | E |
| EC-BHV-21 | Caret scroll-into-view with sticky header, mobile toolbar, keyboard inset, nested scrollers | Minimal scroll; never hidden; no recentring jitter while typing | E |
| EC-BHV-39 | Toolbar and counts of the editor in a long document, in the page and in a scrolling box | The toolbar stays at the top and the counts at the foot (with a mouse). The caret never goes under either | E |
| EC-BHV-40 | An editor given more height than its text, pressed far below the last line | The caret goes to the end of the text at once, also right after the page has opened: letters typed behind the press are not lost while its code is on the way | E |
| EC-BHV-41 | Page Down, Page Up, Home and End on a Mac, where they move the page and not the caret | The page goes there smoothly and stays; the next letters bring the line with the caret back. With Shift they select, and the page moves by the least amount | E |
| EC-BHV-22 | Scroll anchoring when content above grows (images, remote insert, AI) | Visible content doesn't jump (> 1 px): reserved sizes + compensation | E |
| EC-BHV-23 | Cut/copy with empty selection (`emptySelectionCopy`) | Default no-op; `"block"` copies current block; never copies/cuts nothing silently into clipboard | U |
| EC-BHV-24 | Key repeat (held Backspace/arrows/Enter) over 10k-block doc | No dropped keys; frame time within budget; undo grouping sane | B |
| EC-BHV-25 | Dead keys, AltGr combos, non-Latin layouts, numpad, Mac Option characters | Shortcuts don't swallow typed characters; AltGr (Ctrl+Alt) never triggers Ctrl+Alt shortcuts on Windows layouts | E |
| EC-BHV-26 | Spacebar/Enter on focused UI buttons vs editor typing | Activates the button, not the editor; focus ring visible | E |
| EC-BHV-27 | Selection invariants after every operation (fuzz) | Valid, visible, never inside closed/hidden content; text conservation oracle holds | P |
| EC-BHV-28 | Pointer type switching (mouse↔touch↔pen) mid-session on hybrid devices | Thresholds/affordances update per event `pointerType`; no stuck states | E,M |
| EC-BHV-29 | Browser/OS selection quirks: Safari triple-click extends into next block; Firefox ctrl-click on links; Chrome Android selection handles | Normalized or documented; per-browser tests (WebKit/Firefox/Chromium) | E |
| EC-BHV-30 | `Backspace` at the start of a line below a list, a quote or a callout (one line, several, nested; another one right below; an empty line; two lists of one or two kinds around it; the first line of a column) | The text joins the last line above, wherever that is; nothing else moves. Two lists of one kind that touch then are one. An empty column goes, one with text stays | U |
| EC-BHV-31 | `Delete` at the end of a line above a list, a quote, a callout, a table; at the end of the last line in one; in an empty line, item, quote or callout; at the end of a column | The next line's text joins; a container left empty goes; sub-items of the line that moved stay in the list. An empty line goes and the next block keeps its kind. A table is selected. At a column's end nothing | U |
| EC-BHV-32 | The block between two halves of a list is deleted, cut or removed by its id | The halves are one list again, in the same undo step | U |
| EC-BHV-33 | `Tab` / `Shift-Tab` with several items or paragraphs selected, as blocks or as text; with one block selected; in a toggle's title | All of them move one level, stay in order and stay selected, one undo step; items below lifted ones stay below them. One selected block: the key leaves the editor. In the title: consumed | U |
| EC-BHV-34 | Backspace or Delete at the edge of a line, Tab in code or in a list, Mod-Enter, Enter in code, in a caption, out of a quote or on selected blocks, an arrow on selected blocks, a move through a list, or a new equation, before the chunk it needs has loaded; more is typed or pasted behind it, or the person clicks elsewhere | The press is taken and played again when the code is here, each once; letters, keys and pastes behind it wait with it and follow in order (what is typed for a new equation goes into its field); a click elsewhere leaves them the place they were pressed at, and the caret stays where the person went. Keys in the middle of a line and select all never wait. After three seconds nobody waits any longer: what was typed goes where the caret is and the engine's own handling applies, as it does offline. Letters of a composition do not wait | U, E |
| EC-BHV-35 | `Backspace` or `Delete` where text and code meet | The caret crosses to the other side and nothing joins, so no bold or link is lost; an empty line of text goes | U |
| EC-BHV-36 | `Backspace` at the start of an indented line | One indent less for each press, then it joins the line above | U |
| EC-BHV-37 | A block of any kind turned into any other from its menu (text, headings, items with and without sub-items, code, toggles, quotes, callouts), one or several at once | Every word stays: a toggle's title is the line and its body stands under it, a quote or callout becomes a line for each of its lines, several items in a quote stay a list. The numbers below go on, the id and colors stay with the block, one undo step. A choice that cannot apply is not offered | U |
| EC-BHV-38 | `Tab` and `Shift-Tab` in code: an empty first line, the caret before or inside the indent, a selection that ends at the start of a line | One step less wherever the caret stands in the line, and nothing when there is no indent; lines move together in one undo step; a line the selection only reaches stays | U |

## 30. Sorting & reordering (`behaviors.md §7`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-SRT-01 | Sort list items with nested children | Siblings only; subtrees move with parents; stable; undo exact; selection restored by ids | U,E |
| EC-SRT-02 | Locale-aware collation (Arabic, German ä, Swedish å, numeric `item 2` < `item 10`) | `Intl.Collator(locale,{numeric:true})`; locale from block `lang`/editor locale; documented fallback | U |
| EC-SRT-03 | Sort table with merged cells / spanning header | Refused with clear message when spans cross sort region; otherwise OK; never corrupts spans | U,E |
| EC-SRT-04 | Table sort by number/currency/date/percent/mixed/blank columns, RTL numerals | Type detection per column with locale parsing; blanks last; mixed → text sort with notice; Arabic-Indic digits parsed | U |
| EC-SRT-05 | Header row/column present or absent; frozen/sticky header | Header excluded (auto-detected, overridable); row attrs/ids preserved | U |
| EC-SRT-06 | Sort tasks (completed to bottom) and checked state stability | Stable; checked preserved | U |
| EC-SRT-07 | Sort with selection spanning multiple lists/blocks of different types | Only comparable siblings sorted; others untouched; report | U |
| EC-SRT-08 | Reorder via drag when sort is "active" (sorted view in database) | In documents sorting is a one-time command (no persistent sorted state); databases keep view-level sort separately (`database.md`) | U |
| EC-SRT-09 | Sort in collab while others edit rows | One transaction; remote edits merge by row id/position mapping; convergence fuzz includes sort. `openOtSync` puts back by block id what a rebase would drop (`sync/keep-edits.ts`). Whatever the other one writes, splits or erases meanwhile: every letter is there once, and what was erased is gone (`letters-at-once.test.ts`). | P |
| EC-SRT-10 | 5k-row table / 10k-item list sort | ≤ 200 ms; one undo step | B |
| EC-SRT-11 | Keyboard/AT sorting via menu/command palette; announcements | "Sorted 12 rows by Name (A–Z)" in live region | E |
| EC-SRT-12 | Reorder (drag/keyboard) of blocks inside nested islands & columns | Constrained to valid containers; island content moves as one unit | E |
| EC-SRT-13 | Multi-column table sort (`thenBy`) | The first column decides, later columns break its ties, each with its own direction and key type (auto per column); blanks last per group; stable; one undo step; a missing tie-break column is refused (`column-out-of-range`); works through `commands.sortTable`, `blocks.sortReport` and the agent op | U |

## 31. Nested editors (`nested-editors.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-NST-01 | Key/clipboard/composition events inside a child editor | Handled only by the child; parent never reacts (typing, paste, drop, IME) | E |
| EC-NST-02 | Click on island frame vs host | Frame → parent `NodeSelection`; host → focus child | E |
| EC-NST-03 | `↓`/`↑` at child boundaries | Synchronous handoff to neighboring parent block; first keystroke after handoff lands in the parent | E |
| EC-NST-04 | Parent arrows onto an adjacent island | Enter it (caret at start/end, goal-x kept); native skip-over prevented | E |
| EC-NST-05 | `Esc` inside child; then `Tab` | Selects island; Tab leaves editor (a11y) | E |
| EC-NST-06 | `⌫` at start of child / empty child | No leak; empty → select island first; second deletes | E |
| EC-NST-07 | Undo/redo while focus is in child vs parent | Isolated histories; `proxy` mode: parent undo restores previous child snapshot | E |
| EC-NST-08 | Rapid typing + parent autosave + attr write debounce | No lost characters; flush on blur/destroy/before save; ordering preserved | E,P |
| EC-NST-09 | Parent moves/deletes the island while child focused or flushing | Pending child write targets the right node (via `getPos` at write time) or is discarded safely; no exceptions | U,E |
| EC-NST-10 | Duplicate/copy-paste an island (attr and reference storage) | Attr: deep copy with new ids; Reference: same `docId` (linked) unless "Duplicate with content" creates a new doc | U |
| EC-NST-11 | Depth limit exceeded (2 default, 4 hard) | Insert refused with message; paste flattens deeper islands to static content + issue | U |
| EC-NST-12 | Reference cycles (A→B→A, self-reference) | Detected by `path/docId` chain; island shows "Circular reference" placeholder; no recursion | U |
| EC-NST-13 | Forbidden/missing/deleted referenced doc | `onMissing` placeholder with request-access hook; doc untouched | U,E |
| EC-NST-14 | Lazy mount: scroll into view, click, focus, search navigation, keyboard activation | Mounts synchronously on intent; first keystroke preserved; caret at click point | E |
| EC-NST-15 | `maxLive` eviction with unsaved edits in an evicted island | Eviction flushes first; never evicts a focused/dirty island | U |
| EC-NST-16 | 200 islands page load/scroll/memory | Lazy: ≤ 40 ms mount cost at load, ≤ 8 MB; eager mode documented slow | B |
| EC-NST-17 | Selection spanning into an island | Mapped to include the whole island; copy includes nested doc JSON; delete removes island | E |
| EC-NST-18 | Read-only/commentOnly/locked cascade; child more restrictive | Cascades; a child can't be less restrictive; mode switch updates islands without remount | E |
| EC-NST-19 | Different locale/dir/preset in island | Own `lang/dir`; UI mirrors per island focus; boundary keys mirror correctly | E,V |
| EC-NST-20 | Overlays from child (slash, bubble) and parent simultaneously | One overlay stack; exclusivity rules; `Esc` closes top-most; positions accurate (`geometry.md`) | E |
| EC-NST-21 | Comments/mentions/uploads inside islands | Anchors carry path; uploader inherited; placeholders tracked by manager across editors | E |
| EC-NST-22 | Find/replace across islands | Included; navigation mounts/focuses; replace-all groups per-editor transactions in one report | E |
| EC-NST-23 | Collab: concurrent edits to the same island attr (B) vs reference (C) | B: the last write wins; C: fine-grained via its own sync; fuzz covers both | P |
| EC-NST-24 | Export/import: expand vs reference; fidelity report | Round-trip exact for expand; reference mode lists references in report; package includes referenced docs on request | U |
| EC-NST-25 | SSR/hydration of islands | Static render → hydrate lazily; no mismatch | E |
| EC-NST-26 | Screen reader entry/exit announcements; focus order | "Editing embedded note, press Escape to return"; no trap | M,E |
| EC-NST-27 | Drag island by frame handle; drag text from child into parent (and reverse) | Frame drag moves island; text drags use paste pipeline into target schema with fidelity report | E |
| EC-NST-28 | Destroy parent while child has pending writes/uploads | Flush best-effort; uploads aborted/continued per policy; no orphan listeners | U |
| EC-NST-29 | Shadow DOM / iframe hosts | Island event isolation and portals work (composedPath/portal host) | E |
| EC-NST-30 | `history:"proxy"` memory/size with large child docs | Snapshots structurally shared where possible; capped depth; documented cost | B |
| EC-NST-31 | `defineNestedEditorBlock` (custom block, attr storage) | Valid id (`island` and malformed ids rejected); child document round-trips through JSON/HTML/lossless HTML; declared per editor (two editors never share blocks); coexists with the built-in `island` | U,E |
| EC-NST-32 | Reference storage format and sanitizing | Only `docId` (charset-checked, ≤128), cached `title` (≤200) and `preview` (≤500) are stored: never the document; hostile ids/titles/presets are cleaned; HTML/Markdown carry the title; fidelity notes list the dropped attrs | U |
| EC-NST-33 | Reference block loads from and writes to the store | `<Editor nestedStore>`; the child loads on mount (lazy modes `visible`/`focus`/`eager`), saves are debounced (300 ms) into one write, flushed on `Esc`, blur and unmount; the cached title follows the first line | U,E |
| EC-NST-34 | Missing document / no store | `onMissing: "placeholder"` (default) shows "not available" (`role=status`); `"empty"` opens an empty editor that creates the document on first edit | U,E |
| EC-NST-38 | Reference block without a document / "Change document" | With a store that can `list`, the block shows a search combobox (arrows, Enter, Esc cancels a change without leaving the block), lists documents, offers "Create “title”" only once the results for that title are in; chosen id + title are stored in the node | E |
| EC-NST-39 | A press or a double press in the words of a card (Firefox puts no caret in what can be dragged) | The caret stands and the word is selected where the mouse is; a press beside the words can drag the card | U,E |
| EC-NST-35 | Change from elsewhere | `store.subscribe` change → child reloads; the echo of our own save, or a change while unsaved text is queued, never reloads (no lost typing); deletion elsewhere → placeholder | U |
| EC-NST-36 | Save failure | `saveFailed` + announcement + `data-save-failed` outline; the text stays queued and the next change/flush retries; nothing thrown | U |
| EC-NST-37 | `NestedDocumentStore` contract (`nestedStoreContract` in `@satrain/testing`) | Missing → `ok(null)`; save/load round-trip incl. Arabic; subscribe/unsubscribe | U |

## 32. Stores, journal & recovery (`stores.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-STO-01 | Crash/reload with unsaved edits | Journal offers Recover/Compare/Discard; remote never overwritten automatically | E |
| EC-STO-02 | Journal torn write / checksum failure / schema mismatch | Torn tail ignored; corrupt record skipped with report; newer schema → recover as read-only JSON export | U,P |
| EC-STO-03 | CAS save conflict (two tabs/devices) | `{conflict: remote}`; UI: keep mine / take theirs / merge (block reconcile); nothing lost | U,E |
| EC-STO-04 | Duplicate/retried save (network flap) with idempotency key | Applied exactly once; same result returned | U,P |
| EC-STO-05 | Store returns a different `docHash` than sent | `E_SAVE_MISMATCH`; retry; alert; paranoid mode re-load compare | U |
| EC-STO-06 | Quota exceeded / IndexedDB unavailable / private mode / Expo restrictions | Fallback to memory with visible "unsafe: changes only in this tab" notice; remote sync continues | U,E |
| EC-STO-07 | Safari 7-day eviction / OS storage purge | Treated as non-durable; journal never the only copy once the remote is reachable; documented | M |
| EC-STO-08 | Multi-tab same doc: writer election, follower behavior, leader tab closes | New leader elected within 2 s; no duplicate saves; follower live-updates | E |
| EC-STO-09 | Logout/user switch on shared device | `stores.clear({userId})`; namespaced keys prevent cross-user bleed; test with two users sequentially | E |
| EC-STO-10 | `ephemeral` editors | No writes to any persistent store (spy on IndexedDB/localStorage/network) | E |
| EC-STO-11 | Draft restore for chat/comment composers across reload, edit, send failure | Restored exactly; cleared only after successful send; failure keeps draft | E |
| EC-STO-12 | Outbox: uploads/blobs persisted across reload; large blobs | Resume after reload; blob size cap; missing blob → Retry-with-file prompt | E |
| EC-STO-13 | Storage latency spikes (slow IDB) | Never blocks typing; journal skips/coalesces; backpressure metrics | B |
| EC-STO-14 | Slice persistence migrations (`version` bump) | Old persisted slice migrates or resets with default; never throws | U |
| EC-STO-15 | Composed stores read-through/write-behind: ordering, failure of write target | Cache never ahead of durable store without outbox entry; failures surface; hash-compare in `mirrorStores` | U,P |
| EC-STO-16 | Delta journal compaction / replay determinism | Replay yields identical canonical JSON as live state (property test) | P |
| EC-STO-17 | Journal while collab is active | No double-journaling; recovery uses adapter state; status exposed | U |
| EC-STO-18 | Encrypted store: key unavailable/rotated | Graceful "locked" state; no plaintext fallback written | U |
| EC-STO-19 | Large documents (50k blocks) journal/save | Delta journal; chunked remote save; budgets honored | B |
| EC-STO-20 | `documentKey` change mid-save/mid-journal | Old doc flushed to its own keys; no cross-document writes | E |
| EC-STO-21 | Time/clock skew affecting TTL/expiry | TTLs use monotonic/server-agnostic logic; skew can only shorten retention, never corrupt | U |
| EC-STO-22 | Concurrent `KeyValueStore` writers (multi-tab) to the same key | Last-writer-wins with `subscribe` notifications; documented; contract suite covers | U |
| EC-STO-23 | `DocumentStore.subscribe` remote update while local edits pending | Block-level reconcile (not overwrite); conflict surfaced; local edits preserved | E |
| EC-STO-24 | Convex document size limit / chunking | Chunked or externalized storage with pointer; load reassembles; integrity hash across chunks | U |
| EC-STO-25 | Scratch stores disposal (unmount, TTL, key change) | Listeners/timers/uploads released; leak test | U,B |

## 33. Lossless data & fidelity (`fidelity.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-LSS-01 | JSON/HTML-lossless/Markdown-extended/`.satrain` round-trip over random docs (all features, RTL, ZWJ, empty blocks) | `canonical(from(to(d))) = canonical(d)` exactly | P |
| EC-LSS-02 | L2 exports (portable MD, text, DOCX, CSV) | Fidelity report lists exactly the losses (oracle: diff == report); `strict` throws | P,U |
| EC-LSS-03 | Markdown sidecar: body unchanged | Exact restore of full doc (ids, attrs, marks) | U |
| EC-LSS-04 | Sidecar after external edits: text edit, delete, insert, reorder, type change | Unchanged restored 100 %; edited re-attached ≥ 98 %; new never falsely merged; ambiguous reported | P |
| EC-LSS-05 | Sidecar tampered/corrupt/truncated/hash mismatch/oversized | Falls back to portable import + report; never throws; never trusts sidecar HTML/URLs (re-validated through schema/url-policy) | U |
| EC-LSS-06 | Sidecar security: hostile JSON (prototype keys, deep nesting, giant arrays) | Same hostile-corpus protections as normal load | U |
| EC-LSS-07 | Duplicate IDs after external copy/paste of Markdown blocks | Deterministic repair; report lists duplicates | U |
| EC-LSS-08 | Comments on deleted/edited blocks after external edit | Threads orphaned/re-anchored with reasons; none silently dropped | U |
| EC-LSS-09 | Unicode fidelity: bidi controls (LRM/RLM/FSI…), ZWJ/ZWNJ, variation selectors, non-BMP, combining marks, NBSP, tabs, `\r\n`, BOM | Preserved exactly in lossless formats; normalization (`\r\n`→`\n`) reported where it happens (portable MD); never silent NFC/NFKC on content | U,P |
| EC-LSS-10 | Lone surrogates / NUL / control characters in input | Rejected at load with issue (cannot be represented in JSON/HTML safely); exports never produce them | U |
| EC-LSS-11 | Attr numeric precision & ranges (`width` 33.333, `aspectRatio`, colwidth arrays) | Exact round-trip (no float drift: serialized with shortest round-trip repr) | P |
| EC-LSS-12 | Date/time fidelity (date-only vs datetime, zones, calendars) | Stored value round-trips; display calendar not stored; no TZ shifts in date-only | U |
| EC-LSS-13 | Asset handling in `.satrain`/HTML/MD: embed/reference/rehost; missing assets; huge assets | Policy honored; checksum per asset; missing assets reported; size caps; streaming zip (bounded memory) | U,B |
| EC-LSS-14 | Upload placeholders in exports | Policy: omit with report / export as interrupted; never a `blob:` address; both reports count the file | U |
| EC-LSS-15 | Nested editors (B/C), databases, mentions, comments in exports | Expand/reference per option; database snapshot export; mentions lossless via directives; comments only in package/`includeComments` | U |
| EC-LSS-16 | DOCX round-trip within profile; RTL paragraphs, fonts, tables with spans, images, lists | L2 within profile; report for the rest; an indented quote stays out of the list before it, two tables of contents stay two; Word/Docs opening checks in golden corpus | U |
| EC-LSS-17 | Google Docs/Word/Notion/Obsidian import golden corpus | Expected JSON + report committed; any change reviewed | U |
| EC-LSS-18 | Idempotence: `export(import(export(d)))` stable bytes | Byte-identical for lossless formats | P |
| EC-LSS-19 | Cross-version: v1 fixtures loaded by vN (migrations), exported, re-imported | Same canonical JSON after migration; never loses unknown attrs (preserved or reported) | U |
| EC-LSS-20 | Import limits (size/depth/cells) and partial failures | Fail closed with report or truncate **only with explicit report**; never partial silent import | U |
| EC-LSS-21 | Concurrent attr edits (same key / different keys) under sync | Different keys merge; the last write to the same key wins; fuzz verifies (`packages/core/tests/sync-attrs.test.ts`). There is no `sync:conflict` event | P |
| EC-LSS-22 | Offline edits rejected by server (permission/schema) | Preserved locally; offered as `.satrain`/JSON download; no loss | E |
| EC-LSS-23 | Fault-injection stores (truncate/duplicate/reorder/corrupt) | Detected (hash/CAS/length framing) or healed; never accepted silently | P |
| EC-LSS-24 | Fidelity report schema evolution | Versioned; old consumers ignore unknown fields | U |
| EC-LSS-25 | Streaming/partial exports of huge docs | Chunked serialization with bounded memory; progress/abort; deterministic output | B |
| EC-LSS-26 | Policy `redact` applied on export/copy/AI | Redaction reported in fidelity (as intentional loss) and recorded for exports (`policy/exports.ts`). Copying does not redact, because a cut and paste must not lose text | U |
| EC-LSS-27 | Pasted internal JSON from another Satrain version/preset/disabled features | Neutralized per receiving schema with report (no hidden drops) | U |
| EC-LSS-28 | Markdown extended syntax inside code fences / quoting / HTML blocks | Directives never parsed inside code; escaping rules round-trip | P |
| EC-LSS-29 | Line endings/encodings in files (UTF-8 BOM, UTF-16, Windows-1256 and 1252 as Excel writes them) | Decoded correctly; reported if transcoded | U |
| EC-LSS-30 | Round-trip through external tools (git diff/merge on `.md` with sidecar) | Merge conflicts in sidecar region handled: sidecar ignored with report when hash invalid; body wins. Text after the sidecar and both sides of a git conflict are kept. | U |

## 34. Geometry & positions (`geometry.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-POS-01 | Popover/bubble anchored under scale/zoom/nested scroll/Shadow DOM/iframe | ≤ 1 px (0 at top-level host) | E |
| EC-POS-02 | Editor inside a CSS-`zoom` or transformed host dialog | Portal host resolved outside offending ancestors/top layer; dev warning; positions exact | E |
| EC-POS-03 | Caret rect for empty blocks, atoms, gap cursor, end of wrapped line, bidi boundary | Usable rect (never zero-size/NaN); both carets exposed at bidi boundaries | E |
| EC-POS-04 | Selection spanning lines/blocks: bubble anchors to first line inline-start | Not the center of the bounding box; flips below when clipped | E |
| EC-POS-05 | RTL scroll containers (`scrollLeft` ≤ 0), horizontal table scroll, sticky columns | Helpers normalize; handles/guides align | E |
| EC-POS-06 | Sticky/fixed host header overlapping the top | Auto-detected `collisionPadding`/`scrollMargin`; caret and popovers never hidden | E |
| EC-POS-07 | Mobile keyboard show/hide, `visualViewport` resize/scroll, pinch zoom | Docked UI follows; overlay positions use visual viewport offsets; hover UI disabled when pinch-zoomed | M,E |
| EC-POS-08 | Fractional DPR (1.25/1.5) lines and borders | `snap()` yields crisp 1-px lines; no 0.5 px shimmer | V |
| EC-POS-09 | Fonts/images loading shift layout while overlay open | Overlay re-anchors before next paint; no stale position frame | E |
| EC-POS-10 | Container resize (sidebar toggle, split pane) while handle/menu open | Re-measure on `ResizeObserver`; positions correct within 1 frame | E |
| EC-POS-11 | Drop indicator in nested lists/columns/toggles/cells at any scroll offset (RTL too) | Within ±1 px of computed gap; depth by pointer x; mirrored in RTL | E |
| EC-POS-12 | `posAtCoords` blind spots (margins, between blocks, inside atoms, nested islands) | `hitTest` returns the right kind/pos; corpus of 60 points | E |
| EC-POS-13 | Scroll containers: window, nested overflow, `overflow: clip`, scroll-snap, `scroll-padding` | `scrollIntoView` scrolls the right ancestor minimally; honors padding/snap | E |
| EC-POS-14 | Large documents: block index build/lookup cost; virtualized/contained blocks | O(log n) lookup; build ≤ 20 ms @50k; invalidation incremental | B |
| EC-POS-15 | Presence carets/labels near edges, in tables, wrapped lines, RTL | Within 1 px of `coordsAtPos`; labels flip/clip-avoid | E |
| EC-POS-16 | Find highlights & current-match outline positions in scroll/zoom/RTL | ≤ 0.5 px vs match range rects | E |
| EC-POS-17 | Tooltips on handles/buttons near viewport edges, in portals, RTL | Flip/shift; never clipped; delay rules | E |
| EC-POS-18 | Top layer (popover API) availability/fallbacks across browsers | Falls back to body host; z-order tokens; tests per browser | E |
| EC-POS-19 | Media resize math under scale/zoom/DPR; handles at corners in RTL | Pointer delta divided by effective scale; edges follow logical side | E |
| EC-POS-20 | Multiple editors/overlays stacking contexts (modal over editor over page) | Single overlay manager; z-order via tokens/top layer; no cross-editor interference | E |
| EC-POS-21 | Forced layout audit during typing/drag/scroll | Zero forced reflows in handlers (trace assertion) | B |
| EC-POS-22 | Print/PDF layout positions (page breaks, columns, tables) | No overlays; geometry-independent | V |
| EC-POS-23 | Browser zoom 25 %–500 % | Layout reflows; overlay positions exact at all levels | E |
| EC-POS-24 | Wrapped long words/URLs and `overflow-wrap:anywhere` | Caret/rects correct per fragment | E |
| EC-POS-25 | CSS `writing-mode` vertical text (documented unsupported) | Clear unsupported notice; no crashes | U |

## 35. Chat composer & profiles (`profiles.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-CHT-01 | `Enter` sends, `Shift+Enter` newline; touch devices default to newline + send button | Per `submitOn`; `enterkeyhint="send"` on mobile | E |
| EC-CHT-02 | Enter during IME composition (CJK/Arabic keyboards, predictive text) | Never sends; confirms composition only | E,M |
| EC-CHT-03 | Send failure (network/validation) | Content, attachments and caret preserved; error shown; retry works; no duplicate send (idempotency key) | E |
| EC-CHT-04 | Double-send (rapid Enter, button double-click) | One message. The composer is empty and free for the next one at once; what is sent meanwhile goes after it, and a failure brings all of it back | E |
| EC-CHT-05 | Draft persistence across reload/navigation/conversation switch | Keyed per conversation; restored; cleared on send; `ephemeral` off | E |
| EC-CHT-06 | Auto-grow min/max rows; paste large text; RTL; resize on font load | Smooth growth, scroll inside at max, no layout jump, caret visible | E,V |
| EC-CHT-07 | Attachments tray: paste image/files, drag-drop, cancel/retry, limits, order | Tray items track uploads; `onSubmit` waits or blocks per `awaitUploads`; limits enforced | E |
| EC-CHT-08 | Mentions/emoji/slash commands inside chat; mention list in RTL; mobile | Same grammar as full editor; sheet on mobile; structured refs in output | E |
| EC-CHT-09 | Markdown shortcuts and typography in chat (code, quotes, lists); `chat.markdownShortcuts` off | Honor toggles; no rule firing inside code | U,E |
| EC-CHT-10 | Edit-in-place of a sent message (lazy editor swap), `Esc` cancels, Enter saves | Static message ↔ editor swap with identical layout; caret at click point; unsaved changes warning on navigation | E |
| EC-CHT-11 | Quote/reply insertion and removal | Quoted block with attribution; backspace removes quote cleanly | E |
| EC-CHT-12 | Message list of 5,000 messages (static `<Content>`) + one composer | Scroll 60 fps; memory ≈ 5k × 0.8 KB; no editor instances in the list | B |
| EC-CHT-13 | Typing indicator events throttling/privacy | ≤ 1 event / 3 s; no content; stops on blur/send | U |
| EC-CHT-14 | Output formats consistency (`json`, portable `markdown`, `text`) | All derived from one snapshot; mentions structured; round-trip lossless for JSON | U,P |
| EC-CHT-15 | Character/word/mention/attachment limits and paste truncation | Counter, warnings, message; server limits are host's | U,E |
| EC-CHT-16 | Accessibility: composer label/role, send/disabled states, announcements, 44 px targets | axe clean; announcements for send/failure | E |
| EC-CHT-17 | `inline` profile: Enter disabled, paste flattening, newline stripping, placeholder, max length | Single-line semantics; `submitOn`; no blocks created | U,E |
| EC-CHT-18 | Profile switching (chat → blocks) on stored content | Content unchanged; features simply enable; no migration | U |
| EC-CHT-19 | Many composers on one page (inline reply boxes in a thread list) | Lazy mount on focus; ≤ `maxLiveEditors`; memory budget holds | B |
| EC-CHT-20 | Offline send: queue in outbox, optimistic message, retry order, failure state | Messages queued durably; order preserved; duplicates impossible (one queue entry per idempotency key; the host de-duplicates redeliveries) | U,P |
| EC-CHT-21 | Outbox in several tabs of the same conversation | One leader (Web Lock) persists and delivers; followers mirror its items and forward enqueue / retry / discard (acknowledged, re-sent); the next tab takes over when the leader's tab closes and delivers the persisted queue; no duplicates | U/E |
| EC-CHT-22 | `<ChatComposer>` with no options, empty, with two lines, in Arabic | One line high with the plus, the words and a round send button; it asks to write a message in the language of the editor and grows upward | E |

## 36. Reliability & diagnostics (`reliability.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-REL-01 | Feature plugin throws inside a transaction/handler | Caught at the boundary; document intact; feature disabled for session after N failures with notice; `error` event | U,E |
| EC-REL-02 | NodeView render throws / hangs | Per-node error boundary placeholder with raw JSON + copy; editor usable | E |
| EC-REL-03 | Adapter failure (uploader/sync/AI/store) | Degrades per ladder; local-only mode banner; journal on; no crash | E |
| EC-REL-04 | Load throws (migration/validation/feature) | **Safe mode**: read-only + raw viewer + export; original JSON untouched | U,E |
| EC-REL-05 | `diagnose()` detects: duplicate/missing ids, schema invalidity, orphan uploads/threads, history/collab conflict, decoration desync | Typed report; zero issues after every fuzz op | P |
| EC-REL-06 | Flight recorder & `replay(log)` | Replay reproduces a recorded bug deterministically; no content captured by default | U |
| EC-REL-07 | Crash-during-save/upload/replace-all (fault injection at every step) | Recoverable state; no partial application (atomic transactions) | P |
| EC-REL-08 | Unhandled promise rejection / error in event handlers of host callbacks | Isolated; reported via `onError`; editor continues | U |
| EC-REL-09 | Long tasks (> 50 ms) during interaction | Measured via PerformanceObserver locally; budgets; offenders listed in report | B |
| EC-REL-10 | Memory pressure / `deviceMemory` low → lite mode | Auto-enabled caps; functionality intact | E |
| EC-REL-11 | Browser extension/spellcheck/Grammarly DOM mutations inside the editor | `ignoreMutation` policies; no document corruption; documented attributes to opt out (`data-gramm="false"`) | E |
| EC-REL-12 | Translation tools (Google Translate/Chrome translate) mutate DOM | `translate="no"` on UI chrome; the content follows the page; no crashes | E |
| EC-REL-13 | Page lifecycle: bfcache restore, tab discard, `freeze/resume` | State re-validated on `pageshow`/`resume`; adapters reconnect; no stale editor | E |
| EC-REL-14 | Chaos suite (network flap + storage failure + tab close mid-operation) | The invariants in `reliability.md §1` hold | P |
| EC-REL-15 | Self-test mode in production builds (sampled `diagnose()`) | Overhead ≤ 1 % CPU; results to `onEvent` | B |

## 37. Memory & footprint (`profiles.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-MEM-01 | Create/destroy 100 editors per profile | Heap Δ < 2 MB; no detached DOM; listeners = baseline | B |
| EC-MEM-02 | Mount/unmount 1,000 NodeViews of each heavy type (image, table, code, embed, math) | No growth; observers disconnected | B |
| EC-MEM-03 | Long session: 1 h scripted typing/formatting/undo at 10k blocks | Heap growth < 10 %; undo capped; decorations stable | B |
| EC-MEM-04 | Image-heavy doc (1k images): decode/blob lifecycle | `blob:` revoked; `ImageBitmap.close()`; lazy decode; heap bounded | B |
| EC-MEM-05 | Large paste/import (50 MB) peak memory | ≤ 3× input; abortable; UI responsive | B |
| EC-MEM-06 | Search index retention and release | Dropped after idle; none after destroy | B |
| EC-MEM-07 | Yjs doc growth with heavy editing (tombstones) and GC | GC on; compaction cadence keeps size bounded; documented | B |
| EC-MEM-08 | Lite mode on low-memory devices | Caps applied; budgets met | B |
| EC-MEM-09 | Bundle budgets per profile (`size-limit`) | Fail the size check on regression; per-feature import tree-shaking test | L |
| EC-MEM-10 | Dependency budget (unique runtime packages, licenses) | `check-deps-budget`, `check-licenses` green | L |
| EC-MEM-11 | Instance cost regression (create ms / KB per profile) | Benchmarks vs baseline with tolerance | B |
| EC-MEM-12 | 5k-message chat list + composer | ≈ 4 MB total for messages; composer cost per profile budget | B |
| EC-PERF-30 | The class of a parent changes on a page with 5,000 blocks: focus, theme, a drag | The text is not styled again: no `::placeholder` behind `[class*=…]`, no `user-select` on `<html>` | U |

## 38. Expo DOM bridge (`platforms.md`, `api.md §8`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-EXP-01 | Props that cannot cross the bridge (functions outside native actions, `Date`, `File`, components, cycles, `NaN`) | `checkDomProps` names every offending path and kind; native actions and plain JSON pass | U |
| EC-EXP-02 | Reads are request/response: the handle returns `void` | `createSnapshotClient` resolves per request id, times out (`E_IO`), rejects on dispose, ignores foreign events | U |
| EC-EXP-03 | Native handle misuse (unknown command, editor not ready, rejected content) | Never throws inside the webview: an `error` event with a code; only allow-listed commands run | U |
| EC-EXP-04 | Upload: native `signUpload`, PUT in the webview | The uploader signs through the action; mention search drops stale answers; a rejected `onChange` becomes an `error` event, not an unhandled rejection | U |
| EC-EXP-05 | Native key-value actions as a `KeyValueStore` | TTL enforced on read; JSON round trip; `delete`/`list` forwarded | U |
| EC-EXP-06 | `DomEditor` boots from JSON props, reports changes through the action, swaps documents by `documentKey`, honors `readOnly` mode | Debounced `onChange(json, meta)`; no remount for new action identities; mobile toolbar on by default | U |
| EC-EXP-07 | Safe area and reduced motion from native props | `--satrain-safe-*` on the root **and** the portal host; `data-satrain-motion="reduce"` zeroes motion tokens; rotation updates both | U,E |
| EC-EXP-08 | Real devices: keyboard, Arabic IME, dictation, share sheet, haptics | Checked by hand. Not verified in this repository | M |
| EC-EXP-10 | The Expo DOM example (`apps/examples/expo-dom`) | Compiles against the current `@satrain/*` types (stand-ins for Expo / RN APIs); no `package.json` in the folder (workspaces must not install Expo); NOT run on a device | U |
| EC-EXP-60 | A page with a database is written as DOCX | Its rows are a table when the host hands them over (`databases`); otherwise the report names it, and no stand-in text is written | U |
| EC-EXP-61 | A page in Hebrew, Persian or Urdu is written as DOCX | Paragraphs and tables run from right to left | U |

## 39. Shadow DOM and host CSS (`platforms.md §7–8`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-SHD-01 | `<Editor shadow={{ styles }}>` on a page with a hostile global stylesheet | Editor renders inside an open shadow root with adopted styles (`<style>` fallback); page CSS (`!important`, universal selectors) does not reach it and Satrain's CSS does not leak out | U,E |
| EC-SHD-02 | Typing, shortcuts, toolbar clicks and toolbar roving focus inside the shadow tree | Work as outside (focus and `activeElement` are read from the editor's own tree, not the document) | E |
| EC-SHD-03 | Overlays (bubble, slash, link popover, mobile toolbar) with the editor in a shadow root | Mounted inside the same shadow tree (top layer works); the bubble sits on the selection's first line within 24 px | U,E |
| EC-SHD-04 | Click inside a popover whose page listens on `document` | Not treated as an outside click (`composedPath`, not the retargeted `event.target`); Esc closes | E |
| EC-SHD-05 | axe across the shadow boundary | No violations | E |
| EC-HST-01 | `/` in an editor in a scrolling panel, a dialog, a frame, a shadow root, a moved and scaled parent, under a sticky header, in a part that was hidden at first, beside a second editor; also in Arabic | The list stands at its line and its edge; `Esc` closes the list and not the dialog; a click puts the block where the caret is | E |
| EC-HST-02 | Words are marked and linked in the same places | The bar stands beside the words, the address field has the focus, `Enter` returns to the text | E |
| EC-HST-03 | A block is dragged in the same places | The handle is level with its line, the drop line is at the block under the pointer, the block lands there once | E |
| EC-HST-04 | The app unmounts the editor while a block is dragged, a list is open, words are typed | The gesture ends with the editor: no cursor, class, copy or listener stays on the page, and nothing throws | E |
| EC-CSS-01 | Fixture page renders every block type for host-CSS probes | All 20+ probed elements exist | E |
| EC-CSS-02 | Host preflight inside `@layer base` (Tailwind v4 style) | Computed styles of the editor identical to a clean page | E |
| EC-CSS-03 | Host preflight UNLAYERED (Tailwind v3, normalize.css) with the layered build | Identical to a clean page: `guard.css` hands the editor's elements back to the layers | E |
| EC-CSS-04 | Same host with the flat build (`satrain.flat.css`) imported after the reset | Identical to a clean page (lists, marks, buttons, tables, code, links, headings) | E |
| EC-CSS-05 | Reset-everything stylesheet (Meyer style, unlayered) with the flat build | Identical to a clean page | E |
| EC-CSS-06 | The styles of a new app: rules on plain elements in no layer, centered text, wide letters on the body | Every box and every probe as on a clean page, with either build; a link keeps its look under `a:hover { … }` | E |
| EC-CSS-07 | A page's own class on the root, or its `.satrain-prose h1` rule | It wins over the editor's look, also while the pointer is on the element | E |
| EC-CSS-08 | The build without layers beside the one with layers | Every element has the same computed style, light and dark, English and Arabic | E |
| EC-CSS-09 | Something scrolls inside the page (a table, code, a database, a menu) on a computer that always shows scrollbars | A thin bar in the colors of the theme; in high contrast the bar of the system | V |

### The custom element

| ID | Case | Expected | Test |
| --- | --- | --- | --- |
| EC-ELM-01 | `<satrain-editor>` with an option that does not exist | The text stays in the page and in `value`, `satrain-error` says why, and the next change of an option tries again | U |
| EC-ELM-02 | The element leaves the page | `value` still answers in its `format`, and an option it cannot take leaves the open editor as it was | U |

## 40. Next.js consumer fixtures (`platforms.md §3`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-SSR-01 | `<Editor>` rendered on the server (`renderToString`) | The document is in the HTML as static `satrain-prose` (same classes as the live editor), no `contenteditable`; `ssr="none"` renders an empty surface; `@satrain/react/ssr` exports the same `Content` | U |
| EC-SSR-02 | Hydrating that markup | No hydration/recoverable error; static prose replaced by the live editor right after | U |
| EC-SSR-09 | A framework makes the page at build time and stops at a clock or a random number (Next.js, Cache Components) | `<Editor>` and `<ChatComposer>` bring their own boundary: the page keeps the readable document, and the editor starts in the browser. `<Content>` reads neither, and the same document is the same HTML every time | U |
| EC-NXT-01 | Next.js example, raw HTTP response | Editor content is in the HTML before any JavaScript | E |
| EC-NXT-02 | Browser load with console capture | No hydration mismatch warning; live editor present; typing works and updates the Markdown view | E |
| EC-NXT-03 | Layout shift while swapping static prose for the live editor | Cumulative layout shift < 0.05 | E |
| EC-NXT-04 | React Server Component page with `@satrain/react/ssr` `Content` | Document (incl. Arabic) is in the HTML; no `contenteditable`; no editor engine script loaded; axe clean | E |
| EC-NXT-05 | Control: the editor page does load the engine | The negative check in EC-NXT-04 can fail | E |

## 41. Export: DOCX, CSV, XLSX (`fidelity.md`, `@satrain/export`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-DCX-01 | Export a document with headings, marks, links, nested/ordered/task lists, quote, code, divider, page break, RTL paragraph, table with spans, image | Well-formed OOXML with every required part; structure mapped (styles, numbering instances, `gridSpan`/`vMerge`, `w:bidi` + `w:rtl`); pure (same bytes) | U |
| EC-DCX-02 | Hostile content on export: `javascript:` links, control characters, remote images | No unsafe relationship, XML stays well formed, image becomes a placeholder; every case is in the report | U |
| EC-LSS-16 | DOCX round trip within the profile | Export → import reproduces headings, marks, links, lists (nested/ordered/task), quote, code, tables with spans, alignment, direction; imported JSON loads into the editor; images travel as assets or data URIs; deflate packages, tracked changes, fields and content controls read | U |
| EC-LSS-31 | Inline code with leading/trailing/only spaces and backticks through Markdown | Round-trips exactly (CommonMark padding), never moves the space out of the mark or drops an all-space span | U,P |
| EC-LSS-32 | `getHTML` and `toHTML` of any page: every kind of block and mark, comments (also one that ends inside a word or a number), files still going up, attributes nobody checked, very deep nesting | The same HTML, byte by byte, as when the page was first copied to JSON and checked there; what the short way cannot say for sure goes the long way | P |
| EC-LSS-33 | Words of a page that look like Markdown (`# a`, `- a`, `2026. A year`, `---`, `$x$`, spaces at the start) | The page is the same after Markdown and back. A sign is escaped only where it would mean something | U |
| EC-LSS-34 | Numbered lists in Markdown | Only a number begins one: "Dr. Who" and "ok. fine" are words. Code in an item stays the same however often it is saved. A list begins at its number, also at 0. Letters and Roman numbers become numbers, and the report says so. A box in a numbered item (`1. [x] a`) stays as words, and an item without words of its own keeps the list | U |
| EC-LSS-35 | Boxes in Markdown (`:::callout`, `:::toggle`, columns): words right under the end, `:::` in code or as words, an end that is missing, thousands of openings | No line is lost, code does not end the box, a box without an end stays words, the time follows the length | U |
| EC-LSS-36 | Any words, marks and breaks in any block, through Markdown and back | The same words in the same blocks. Known: two marks that touch without a space, two lists of one kind next to each other, and two addresses without a space between them may join | P |
| EC-LSS-37 | A digit right behind a formula; two formulas with double signs on one line; words that look like that | The formula stays one, the digit stays a digit, and words stay words | U |
| EC-LSS-38 | A page over the limit of the editor is loaded | Nothing is cut without a word: the page is refused with `E_LIMIT`, and the one that is open stays | U |
| EC-LSS-39 | What Markdown can only write another way (a table without a header, a width) | Is in the Fidelity Report | U |
| EC-DCX-03 | Hostile DOCX on import: DOCTYPE/entities, deep nesting, zip bomb, path traversal, missing main part, CRC corruption, unsafe link targets, garbage numbering | Refused with `E_SCHEMA`/`E_LIMIT` before any expansion, or degraded safely; unsafe links dropped and reported | U |
| EC-IMP-01 | CSV parse/export fuzz: separators, quotes, line breaks, edge whitespace, Unicode, lone `;`/tab cells, garbage input | `parseCsv` never throws; export → parse is exact; the delimiter is sniffed from unquoted characters of the first record; the formula guard holds | P |
| EC-IMP-02 | DOCX byte corruption/truncation and random WordprocessingML | Imports to a document the editor accepts, or fails with a `SatrainError`: never a raw `RangeError`/`TypeError` | P |
| EC-IMP-03 | ZIP reader (core, lossless bundles) with corrupt offsets, truncation, random bytes | Entries or a `SatrainError`; local-header and central-directory offsets are bounds-checked | P |
| EC-IMP-04 | XLSX byte corruption/truncation | Imports or fails with a `SatrainError` | P |
| EC-DCX-04 | Table → CSV and CSV → table | RFC 4180 quoting incl. commas, quotes, newlines and Arabic; `= + - @` cells guarded against formula injection (numbers untouched); BOM/`;`/tab input; ragged rows padded; row/column caps | U |
| EC-XLS-01 | Read an Excel workbook: shared/rich/inline strings, numbers, booleans, sparse cells, DEFLATE parts | Every visible sheet becomes a heading + table; columns stay in place; our own export re-imports | U |
| EC-XLS-02 | Dates (serials by number format, 1900 leap bug, 1904 system) | ISO text without a time zone; numeric formats stay numbers | U |
| EC-XLS-03 | Formulas, hidden sheets, notes, drawings, caps, hostile packages | Cached values kept (formulas never evaluated or kept), losses reported, a merged area that would cover words is left apart and reported, caps reported, DOCTYPE/traversal refused | U |
| EC-XLS-04 | Numbers with a format on import (`0%`, `#,##0.00`, money, accounting negatives, `000`) | The text is what the sheet shows, rounded as a person does, without the noise of binary fractions; a form that is not known gives the plain number | U |
| EC-XLS-05 | Texts that look like numbers on export (`007`, a phone number, 16 digits, `1.50`, `15%`, a day) | They become a number with a format only when the sheet shows exactly the same text; every text is there again after a round trip | U |
| EC-XLS-06 | Merged cells, links, direction, column widths, blank cells with a style | Merged cells keep every other cell in its column, in CSV too, and come back; safe links stay; the table reads from the right when the sheet does; blank styled cells do not make it larger | U |
| EC-DCX-05 | Table → XLSX | One sheet, numbers as numbers, text as inline strings, never formulas; sheet name sanitized; column letters beyond Z | U |
| EC-DCX-06 | The same round trip in a real browser | Structure preserved in the live editor; export report empty for the profile | E |
| EC-DCX-07 | Lists, tasks and pictures in a cell as CSV or Excel; CSV with `sep=`, in Windows-1256, past the limits | One line for each item, a done task says so, a picture gives its text; amounts keep no guard sign and the sign goes on import; columns of numbers line up at their end; what the limits cut is told by `onLoss` | U |

## 42. Command palette and shortcuts dialog

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-PAL-01 | Open with `Mod-Alt-k`, type, `Enter` | Dialog with a focused combobox; the first match is active; the command runs on the editor's own selection after focus returns; `palette={false}` disables both | U,E |
| EC-PAL-02 | `Esc`, arrows, no match | `Esc` closes without running and restores focus and caret; arrows move the active option (wrapping); empty state announced | U,E |
| EC-PAL-03 | Headings as commands | "Go to “…”" entries; choosing one moves the caret there and scrolls it into view | E |
| EC-PAL-04 | Shortcuts dialog (`Mod-Alt-h`) | Generated from the keymap registry (rebinding and disabled features show up), grouped by feature, searchable, platform key names, localized names for toolbar actions | U,E |
| EC-PAL-05 | Palette and dialog in light/dark × en/ar | axe clean, RTL layout and Arabic strings, pictures of each | E |
| EC-PAL-06 | Matching | Label prefix > keyword prefix > substring; case, accents and Arabic diacritics folded | U |
| EC-PAL-07 | Arabic text in slash/palette matching | The fold keeps Arabic letters | U |
| EC-KEY-01 | A person or host changes a shortcut or turns it off (`shortcuts` option, `editor.keymap.override`) | The new key works at once and the old one stops, also for find, link, palette, block menu and AI; the browser's own bold, italic, underline and undo do not come back; a key taken from another shortcut goes to the changed one and shows in `conflicts()`; of two bindings of one key only the changed one rests; hints and the shortcuts dialog follow; every key a feature binds is in `keymap.list()` | U,E |

## 43. Documentation and recipes (`docs/recipes`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-DOC-01 | Build the documentation site | Every Markdown doc renders through the product's own pipeline (tables/code survive), no broken internal link, CSP-safe pages, no empty page | U |
| EC-DOC-02 | Two spaces, or a space at the end of a line | Are kept as typed on the page, in HTML and back | U |
| EC-REC-01 | The workspace recipe | The recipe embeds the example verbatim (drift fails the local check), the file is ≤ 150 lines, autosave/outline/RTL/dark/DOCX round trip work in a browser | U,E |

## 44. Compliance enablers (`reliability.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-CMP-01 | Read-only watermark slot (`<Editor watermark>`) | Tiling label over the document while read-only (or always with `watermarkWhen="always"`); `aria-hidden`, no pointer events, never in the document or in exports; a label, not access control | E |

## 45. UI primitives: Tooltip and Sheet (`design-system.md`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-PRM-01 | `<Tooltip>`: hover, keyboard focus, press, `Esc` | Hover shows after the delay, focus-visible at once; hoverable (pointer may enter it), dismissible (`Esc`, press, click elsewhere); `aria-describedby`; never for touch; no wrapper element | E |
| EC-PRM-02 | `<Sheet>`: open, dismiss, swipe | Docked to the bottom with focus inside; `Esc`, backdrop and the close button dismiss and return focus; a long or fast swipe down on the handle closes it, a short one snaps back | E |
| EC-PRM-03 | Tooltip and Sheet in light/dark × en/ar | axe clean, RTL layout, pictures of each | E |
| EC-PRM-04 | A host has icons of its own (`icons`): a component, a path, a path with a filled part | They stand everywhere the name is used, also in menus that load late, in the AI and in databases; an icon that is not named keeps its drawing | U |
| EC-PRM-05 | A host has parts of its own (`components`), or `null` for one | It stands where the built-in one would; `null` draws nothing and loads nothing; every built-in part is exported, so a host can wrap it | U |
| EC-PRM-06 | A component inside the editor brings rows of its own (`useEditorUI`) and leaves | The rows are there and go with it; those of the host stay | U |

## 46. Links between notes, tags and due dates (`noteLink`, `tag`, `due`)

| ID | Scenario | Expected behavior | Test |
| --- | --- | --- | --- |
| EC-TAG-01 | `#tag` grammar: Arabic, nested, mid-word, digits first | After a space, a bracket or the line start; begins with a letter (Arabic too, also after a leading و ف ب ل ك as in `و#مراجعة`); `/` nests; `C#x`, `a#b`, `#1x` are not tags; a trailing `/_-` is left out | U |
| EC-TAG-02 | Typing a tag | No mark while the caret is at its end; marked once a space follows or the caret leaves the block | U |
| EC-TAG-03 | Editing a marked tag | The mark follows the text (renamed in place, removed when the `#word` breaks); only the touched blocks are read (O(edit)) | U |
| EC-TAG-04 | `#` inside code | Code blocks and inline code are never tagged | U |
| EC-TAG-05 | Opening a tag | Like links: a plain click while editing places the caret; Ctrl/Cmd-click, a read-only click or Mod-Alt-T calls `open(name)` | U |
| EC-TAG-06 | A tag typed before the tag scanner chunk has loaded | Nothing is fetched until the editor sees a `#`; edits made while it loads are remembered and marked when it comes, outside history | U |
| EC-DUE-01 | Due words in English and Arabic | `@tomorrow`, `@بكرة`, `@next friday`, `@بعد 3 أيام`, `@2026-12-10`; the longest phrase that is a day (and its time: `@friday at noon`); names and emails are not due dates | U |
| EC-DUE-02 | `@date` on a checklist item | Marked `due` (resolved `YYYY-MM-DD`, written words) once finished, `<time datetime>` with the formatted day as its title; in a paragraph it stays text; due and tag marks carry `dir` from their first strong letter (`@2026-12-10` stays left to right in Arabic) | U |
| EC-DUE-03 | "@tomorrow" written yesterday | The day is fixed when written and kept while the words are unchanged; changed words are read again | U |
| EC-DUE-04 | `insertDue` (the `@` menu's date pick on a task, Mod-Alt-D) | Inserts `@words` with the due mark on a checklist item; refuses elsewhere | U |
| EC-DUE-05 | A due date typed before the due scanner chunk has loaded | Fetched on the first `@`; the task lines typed meanwhile are marked when it comes | U |
| EC-DUE-06 | A host labels due chips (`label(date, raw)`) | The chip shows the label (its own direction); the text stays as typed for Markdown, copy and undo; `<time datetime>` stays; arrows step over a chip and Backspace or Delete takes it whole | U |
| EC-DUE-07 | Midnight, or a new date style | `refreshDue()` draws every chip again from `label`, outside history | U |
| EC-DUE-08 | `insertDue()` with no words, or a pick from the `@` menu | Writes `@YYYY-MM-DD` with `raw` the same day; a pick writes its words (`text`), and `raw` keeps them; a value may carry a time | U |
| EC-DUE-09 | "@بكرة", "@بكرا ٥ العصر" typed on a task | `raw` is the words as typed, `date` their value (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`); edited words are read again | U |
| EC-DUE-10 | Enter after "@tomorrow " or "@بكرة " on a task | The words became a due chip, so the `@` menu has closed and Enter makes a new checklist item (also when space and Enter arrive before the menu re-renders); "@next fri", not a date yet, keeps the menu; Escape closes it at any time | U |
| EC-DUE-11 | `due` without `tag`, `tag` without `link` | The editor builds and marks its words (`excludes` names only marks the editor has, and the mark itself) | U |
| EC-DUE-12 | Dates and times of a task line, as a list of cases | Every case of the shared date list (`packages/core/tests/fixtures/date-phrases.json`, 195 lines) reads the same day, time and spans; "next <day>" is the day in next week and numeric dates follow the reader's order (documented deviations) | U |
| EC-DUE-13 | English and Arabic words, colloquial and formal | today/tod/tonight, tom/tmr/tmrw/tmw, yesterday, day after tomorrow, weekday short and full names, next/this, in 3 days, 3d, 2w, next week/month, weekend, end of month, dec 10, 10 dec, Dec 10 2027, ISO, 12pm, 9:30, 21:00, noon, midnight, morning/evening; اليوم، الليلة، بكرة/بكره/بكرا/باكر، غدا، الغد، غدوه، بعد بكرة، أمس، weekdays with and without ال, الجاي/القادم، بعد ٣ أيام، بعد يومين، الأسبوع الجاي، آخر الشهر، الساعة ٥، ٥ العصر، الظهر، المغرب، الصبح، الفجر، بالليل، ص/م; mixed digits; hamza, taa marbuta, alef maqsura, tatweel, case and diacritics folded; "12/10" follows the reader's order, both days when unknown | U |
| EC-DUE-14 | Words that can grow, and words that are sure | A day without a full clock can grow ("tue" then "5pm"); only words that cannot be read another way are sure (tomorrow, بكرة, next tue, on friday, يوم الخميس, 5pm); "Tom", "sat", "sun", "wed", "may" are not | U |
| EC-DUE-15 | "@tue " then "5pm " | The chip takes the time typed right after it once finished (`@tue 5pm`, `T17:00`); also Arabic (`@الخميس ٥ العصر`) | U |
| EC-DUE-16 | "Call mom tomorrow " on a checklist item, no `@` | Sure words become a chip on Space (the `autoDetect` option, on by default, a getter for a live setting); prose ("Tom sat down", "tomorrow's") never does; never in a paragraph; old text is never chipped behind one's back | U |
| EC-DUE-17 | Backspace right after a chip was made | Turns it back into the words as typed (like undoing an autocorrect), its own undo step, and the words stay text; later Backspace or Delete takes the whole chip, Undo brings it back | U |
| EC-DUE-18 | Escape in the `@` menu | Closes it and leaves the words as text for good (a later space does not make a chip), en and ar | U |
| EC-DUE-19 | A due with a time | Stored as local wall time `YYYY-MM-DDTHH:mm` (no zone) in `<time datetime>`, handed to `label`; a broken time is dropped on load | U |
| EC-DUE-20 | A click on a chip (the date popover), `updateDue` | A month starting on the reader's first day, four tiles (Today, Tomorrow, Weekend, Next week) in fixed places, never on one day (a collision moves a tile's date on a day at a time), each with its date beneath and only the chip's day highlighted (`quickDays`, case table in `due-dates.md`), a typed time read like chips ("5pm", "17:30", "٥م", "الساعة ٥") its reading a quiet hint inside the field at the end side, with quick times and No time (a fifth chip when the row is wide enough, else a bar, by width not language; no stock time input), and Remove; it keeps 12px inside the viewport and flips above when there is no room; a change rewrites the value and the words together (`@2026-12-10 09:30`, read back the same) | U |
| EC-DUE-21 | Copying a chip | The editor's own clipboard keeps the chip; plain text elsewhere reads the label (or the words without one) | U |
| EC-DUE-22 | Arrows over a chip in a right-to-left line | ArrowLeft moves forward over the whole chip, ArrowRight back | U |
| EC-DUE-23 | An IME composition (Arabic keyboards) | Nothing becomes a chip while composing; the key after the composition finishes it | U |
| EC-DUE-24 | The `@` menu on a checklist item | First row: a live preview of what the words mean ("Tomorrow · Sun, Dec 6", the time too), then quick picks narrowed by the words; "12/10" in an unknown order shows both days; a lone `@` offers at least four days; dates use the host's `dateLocale` (its digits); Enter picks the active row | U |
| EC-NLK-01 | A link chip | Atom with `noteId`, optional `blockId`, cached `title`; the host's address on an `<a>`; plain text and Markdown keep the title (`[[title]]`) | U |
| EC-NLK-02 | The target note is renamed | `refreshNoteTitles` rewrites only stale titles, out of the undo history | U |
| EC-NLK-03 | Opening a link | A click opens (it has no caret inside), Ctrl/Cmd or middle click asks for a new tab, Enter opens a selected chip | U |
| EC-NLK-04 | Hostile stored links | A bad id becomes empty (shown struck through), a bad block id is dropped, the title is cut at 300 | U |
| EC-NLK-05 | `[[` and Mod-Alt-L | Both open the `[` trigger with a `[` query, which the React picker reads; a space first when mid-word | U |
| EC-NLK-06 | The `[[` picker (React) | Rows are the host's notes, then "New note “…”" when the host can create one and no note has exactly that title; a pick replaces the typed `[[query` with the chip | U |
| EC-NLK-07 | Picking a link where text follows | One space after the chip to type on; none when a space or punctuation already follows (never two spaces); closing punctuation typed next takes that space | U |
| EC-BLK-01 | Copy link to block (block menu, Mod-Alt-Shift-L) | The caret's (or the given) block id and the host's `blockHref` go to the host's `copy`; refused without them | U |
| EC-BLK-02 | A block becomes another kind: a heading a list, a paragraph a toggle or a quote | It keeps its id, so comments, links and the undo of others find it | U |

## 47. Toolbar fit and focus (`design-system.md`)

| ID | Case | Expected | Tests |
| --- | --- | --- | --- |
| EC-TLB-01 | The fixed toolbar in a narrow container | It never wraps: what does not fit collapses, from the end, into one trailing "more" button (menus stay); the collapsed items work from its menu, in order, with their shortcuts and pressed state; no divider leads, trails or doubles up; right-to-left mirrors. No painted frame shows more than there is room for while the width changes | E |
| EC-TLB-02 | Keyboard on the toolbar with items collapsed | Arrow keys rove over the visible controls and the "more" button only; collapsed controls are out of the tab order and the accessibility tree | E |
| EC-TLB-03 | Focusing a text input in a popover (link address, find) | One calm focus ring: the border turns accent and thickens by a hairline; no second ring around it | E |
| EC-TLB-04 | A recent or custom swatch that would make the text hard to read | A small half-filled disc on the swatch's corner in neutral ink (not an orange dashed ring); the swatch's accessible label says why | E |
| EC-TLB-05 | The caret goes from a heading to text and back on a narrow screen | The toolbar has the same buttons in the same places; the name of the block has a fixed room | E |
| EC-TLB-06 | The toolbar of an editor that is the page | Its first button stands above the first letter of the text, in both directions, and it uses the free room behind the text before anything goes into "more" | E |
