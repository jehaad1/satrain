# Behavior

What happens on a key press, a click, a touch and a drag. If the code and this page disagree, one of them has a bug.

`Mod` is Command on a Mac and Control elsewhere. Start and end follow the direction of the text. All shortcuts are listed in [shortcuts](../generated/reference/shortcuts.md).

## 1. Who gets a key

The first one in this order that handles the key wins.

| Order | Who | Example |
| --- | --- | --- |
| 0 | An input method that is composing | Nothing else runs until it is done |
| 1 | An open menu | Arrows, Enter, Tab, Esc |
| 2 | The mode | Read-only blocks edits and allows moving, selecting, copying and finding |
| 3 | The place with its own rules | Child editor, code, table, toggle title |
| 4 | The features, from the inside out | Lists, quotes, headings |
| 5 | A selected block or a gap | |
| 6 | General shortcuts | Bold, find |
| 7 | The browser | Moving the caret, typing |

`editor.diagnostics.explainKey(event)` tells who handled a key and why.

## 2. Selection

There are carets, text ranges, selected blocks (one or several neighbors), table cells, and the gap cursor beside a block that has no text.

A selection is always valid. It is never inside a closed toggle. Changes from others move it along.

### 2.1 Selecting more and less

`Mod-A` selects the text of the block, then the container, then the document; the page does not move. `Mod-Alt-Shift` with the right and left arrows grows and shrinks the selection: word, sentence, block, container, document.

Shift with the arrows goes on over every kind of block, to the end of the page and back. A closed toggle and an empty caption are passed over. A table that is entered from outside is taken whole.

### 2.2 The way out with Esc

Each press does one step: close the open menu or stop the drag, select the block, select its parent, clear the selection. The only line of a callout or a quote, and the empty body of a toggle, are not a step of their own: the box is selected.

A press or a tap in a selected block puts the caret where it was made.

`Tab` indents in documents. With one block selected it leaves the editor; with several it moves them all. So `Esc` and then `Tab` is the way out by keyboard.

## 3. Caret and scrolling

- The page scrolls only when the caret would leave the visible part, and then as little as possible. It never centers while you type.
- `scroll-padding-top` on the page names the height of a sticky header.
- After an operation the caret is where you would go on: after pasted text, in the block that was moved, in the block after the ones that were deleted.
- Undo restores the selection too.
- Text typed over a selection takes the marks of its first character.

The toolbar of the editor stays at the top while the page scrolls, and with a mouse the counts stay at the foot. The caret keeps clear of both. A page with a header of its own names its height in `--satrain-sticky-top`.

## 4. Keys by place

### 4.1 Paragraphs and headings

| Key | What happens |
| --- | --- |
| Enter at the end | A new paragraph. It keeps direction, alignment, indent and line height, and not the colors (`inheritBlockColors`). Bold goes on. Links, comments and code do not |
| Enter in the middle | Splits. The second part of a heading becomes a paragraph (`headingSplit`) |
| Enter at the start | An empty paragraph above |
| Shift-Enter | A line break |
| Mod-Enter | A paragraph below. In chat it sends |
| Backspace at the start | First a heading becomes a paragraph, then an indented line loses one indent. Then its text joins the line above, also when that is the last line of a list, a quote or a callout. A picture, table or toggle before it is selected and not deleted. After code the caret goes to its end and nothing joins: code has no bold and no links |
| Backspace in an empty block | Deletes it. In a column that holds nothing else the column goes. If it stood between two lists of one kind, they are one list |
| Delete at the end | The text of the line below joins, out of a list, a quote or a callout too; what stays empty there goes. In an empty line the line goes, and what is below stays what it is. At the end of a column or a cell nothing happens |
| Backspace after a mention, date, emoji or equation | Deletes the whole thing |
| Tab, Shift-Tab | Indents and outdents, 0 to 8 (`tabMode`), every selected line at once. In a toggle's title they do nothing |

In `blocks`, an empty block with the caret says what it is: a heading its name, a paragraph how to add blocks. Empty list items, cells and quotes say nothing.

### 4.2 Lists

| Key | What happens |
| --- | --- |
| Enter | A new item. A new task is not done. If the item has children, the new one becomes the first child (`listEnterWithChildren`) |
| Enter in an empty item | One level up, and at the top level out of the list. A task under a bullet stays a task |
| Backspace at the start | One level up, then a paragraph, then it joins. Children are never lost |
| Tab | Under the item before, all selected items together; the first item goes under the last item of a list of another kind right above it, else it cannot, and that is announced |
| Shift-Tab | One level up, all selected items together. Under an item of another kind they stay what they are (a task keeps its tick): the outer list ends above them and goes on below, and what stood below them in that item goes along |
| Mod-Enter | Ticks a task |
| Mod-Shift with up and down | Moves the item with its children |

A block chosen for an empty item (in the `/` menu, from the toolbar, by a command) takes the place of the item: the list ends above it and goes on below it with the next number. An item with text that becomes a heading, a quote, code, a toggle or plain text leaves the list the same way and keeps its words. A table or a callout chosen in an item with text goes under that text; a divider, columns, contents and a page break part the list after it. In a nested list all of this stays inside the parent item. Another kind of list changes the selected items only. A Markdown shortcut at the start of an item does the same as that choice.

Pasting in an item follows the same rules as dropping there: lines and items become items beside it, items of another kind keep their kind, a block stands under the item, a block across the page parts the list, and an empty item gives its place away.

### 4.3 Code

| Key | What happens |
| --- | --- |
| Enter | A new line with the same indent. The third empty line leaves the block (`exitOnTripleEnter`) |
| Mod-Enter | Leaves below |
| Tab, Shift-Tab | Indents and outdents the lines |
| Backspace at the start | An empty block becomes a paragraph. Otherwise nothing happens |
| Paste | Always plain text, a line for each line that was copied |

### 4.4 Quotes and callouts

Enter in an empty last line leaves the container. Backspace at the start of the first line unwraps it. Mod-Enter leaves below.

Pressing the sign of a callout opens the choice of kinds and icons and takes the caret there: after closing it, typing goes on in the callout.

### 4.5 Toggles

| Key | What happens |
| --- | --- |
| Enter at the end of the title | Opens it and goes inside |
| Enter in the middle of the title | The rest moves inside |
| Backspace in an empty title | The toggle becomes plain blocks. What is inside stays |
| Mod-Enter | Opens and closes |
| Down from a closed title | Skips what is inside |
| Enter in an empty last line | Leaves the toggle |

### 4.6 Tables

| Key | What happens |
| --- | --- |
| Enter | A paragraph in the cell |
| Tab, Shift-Tab | The next and the previous cell. In the last cell Tab adds a row |
| Arrows | To the next cell at the edge of a cell, and out of the table at its edge |
| Shift with arrows | At the edge of a cell, selects the cell on that side too. At the edge of the table nothing more happens |
| Backspace with cells selected | Empties them |
| Backspace at the start of a cell | Nothing. Cells never join |
| Mod-Alt with arrows | Adds a row or a column |
| Mod-Alt-Shift with arrows | Moves the row or the column |
| Alt with left or right | Makes the column narrower or wider |

The handles belong to the row and the column under the pointer (to the caret's, by finger) and leave with it. The caret's cell has a handle too. A finger rests on the handle of a row or a column before it drags it, and the line lifts; without the rest the page scrolls. A toolbar shows only over selected cells. While words are typed all of them step aside.

A pasted table or cells from a spreadsheet fill the cells from the caret on, and the table grows when it has too few. When several cells are selected only those are written to: a smaller copy is repeated, of a larger one the part that fits is used. A block a cell cannot hold is pasted as its lines.

### 4.7 Columns

The line between two columns comes when the pointer rests in the gap. It goes with the pointer from side to side, tells what each side has, and is held near a quarter, a third and the middle (Alt lets it go anywhere). A double press makes the row even, the small plus at its head adds a column there, `Esc` puts everything back. The page is written once, at the end. No column gets narrower than 80 px. A finger taps the gap to bring the line.

The gap belongs to two things: beside a block of the next column lies the handle of that block, over the line; everywhere else it is the line. The block menu of a block in a column has the same without a pointer: wider, narrower, even, a column before or after, and all of them as one block ("Select all columns"), which a drag by any handle in it then moves as a whole.

Columns that have no room for each other stand one under the other, by the width of the row and not of the window. There is no line then.

### 4.8 Blocks without text

Pictures, embeds, dividers and others. The first Backspace beside one selects it and the second deletes it. Enter opens an equation, and adds a paragraph below any other. Typing never replaces one: a picture takes the words as its caption, under any other block they start a new line. After an equation is edited the caret stands right behind it. A new picture leaves the caret in a line under it. Arrows go to the neighbors. Turning blocks into another kind leaves these as they are. One without an address, or with one that is refused, says that it did not load, so it can be selected and deleted.

A picture, file or embed that is pasted or inserted has an empty line under it for the caret, unless one is there. One that is dropped is selected where it lands and brings no line. A press on a file or on the row of a sound selects it; Mod with a press opens the file in a new tab.

### 4.9 Captions

An empty caption is not shown, also while the picture is selected. It opens from the picture's tools ("Caption") or the block menu ("Add a caption"), with the caret in it, and closes again when it is left empty.

The lines of a caption follow the place of a small picture (start, center, end). Under a wide one they are centered.

Enter goes to the next block. Shift-Enter breaks the line. `Esc` selects the picture.

### 4.10 Selected blocks

Up and down move the selection. With Shift they extend it. Mod-Shift with up and down moves the blocks. Mod-D duplicates them. Backspace deletes them in one undo step. Typing goes into the first one and deletes nothing.

### 4.11 Inline things

A mention or a date is one step for the caret. Enter opens a selected one. Typing after a link is not part of the link.

### 4.12 Characters that open a menu

`/` for blocks, `@` for people and dates, `:` for emoji, `[[` for links to notes, each only if the feature is on. They work at the start of a line or after a space, and not in code, equations or links, and not while an input method is composing. `Esc` closes the menu and leaves the text.

On a task, words for a day become a due date: `@tomorrow`, `@next friday 5pm`, and the same in Arabic. Backspace right after that turns it back into text. The rows `EC-DUE` in [`edge-cases.md`](edge-cases.md) have all rules.

A list that goes on fades at the edge where it is cut. The block menu and the `/` menu start where the text starts, the handle stays beside the block, pressed, while its menu is open. On a phone the list never covers the line it is typed in, also at the end of the page. A sheet on a phone takes the place of the keyboard, or stands on it when there is something to type; closed by a press beside it, the text has its caret and the keyboard back.

### 4.13 Child editors

See [`nested-editors.md`](nested-editors.md).

## 5. Pointer

| Action | What happens |
| --- | --- |
| Click below the last block | The caret goes to the end, or to a new paragraph |
| Click on a picture or embed | Selects it |
| Double click | Selects the word, by the rules of the language |
| Triple click | Selects the text of the block and nothing of the next |
| Mod-click on a link | Opens it. A plain click places the caret |
| Drag from the margin | Selects whole blocks |
| Right click | Keeps the selection if it is inside |
| Press on a toolbar | The text keeps the focus |
| Go to a row with an arrow in a menu | The next menu opens beside it on the side with room and takes the place of another one. Crossing other rows on the way there does not close it. The arrow key toward it opens it, the other one closes it. On a phone it takes the place of the menu, with a way back |
| Click beside an open menu or panel | Closes it, in the page too, and does what the click does without it |
| Hover | The handle comes after 80 ms and goes after 150 ms. It hides while you type, while the page scrolls and while blocks slide, and is then beside what is under the pointer, also a pointer that rests |

### Closing what is open

- A press beside a menu, a popover or a panel closes it, and the press goes on: the caret goes there, the task is ticked, the other menu opens. The focus stays where the person pressed.
- A mouse closes it on the way down. A finger or a pen closes it when it lifts, and not when it scrolled.
- The button that opened it closes it. A press in its submenu, or in a panel it opened, is a press inside. `Esc` closes one layer at a time.
- The lists of `/`, `@` and `:` follow the words, not the press: they stay while the caret stays with the words (`closedBy="caret"`).

### What is half typed

- A field that writes in place (a cell, a title, a time) writes what was typed when it is left. `Esc` takes it back.
- A panel with a button of its own (a link, an address, a size, a comment, a property, a question to AI) never applies by itself and never throws away. Left by a press or by `Esc`, it has the words again when it is opened again for the same thing. Using it, or Cancel, ends the draft. Drafts live as long as the editor is open.
- AI is one field, from the toolbar, the `/` menu, the keys or the selection. Typing finds an action or asks in own words. The words it is about stay marked. Under an answer the same field takes a wish for it (shorter, in French); the old answer stays pale until the new one begins.
- An answer of AI stays when the person presses in the text; `Mod-J` shows it again. `Esc` or Discard drops it.

## 6. Touch

A tap places the caret. A long press selects a word, as the system does it. The handle is in the docked toolbar: a tap opens the menu of the block and a drag moves it. A finger that moves before the long press is over scrolls the page. Nothing captures a swipe.

## 7. Drag and sort

### 7.1 What can be dragged

Blocks, items with their children, toggles with their content, rows and columns, files from the computer, and selected text.

### 7.2 Steps

Pressed, armed when the pointer has moved far enough (or a finger has rested on the grip), dragging, dropped or canceled. While dragging, the blocks stay in their place, faint; a small copy hangs below the pointer, and a line shows where they will go. `Esc`, a right click, a lost pointer or a window that loses the focus cancels: the copy goes back and the page, the selection and the toggles are as before. A drop is one transaction and one undo step; the blocks travel from the copy to their place and their neighbors make room. The dropped blocks are selected, as blocks. With Alt (Option on a Mac, also Control elsewhere) a copy is dropped. If someone else edits meanwhile, the drag goes on with the new positions.

### 7.3 Where it lands

There is an answer everywhere over the page. The gap nearest by height is meant; between two lines there is one gap to the eye and one place in every container that ends or starts there.

- On arrival the place is the innermost level that exists there and that the pointer is not before. Then every 28 px sideways goes one level out or in: out of a list, into the item above, into a closed toggle. In right to left the sides are mirrored.
- A block that is not an item, dropped between two items, splits the list around it. The second half keeps its attributes and goes on counting. When the block leaves again, the two halves become one list.
- Items keep their kind. A task among bullets stays a task and splits the list; a bullet among numbers is numbered. Items outside a list start one, or join a list of their kind beside them.
- A quote, a callout, a toggle and columns are entered only with the pointer inside their box. Nothing goes above the first line of an item, a quote or a callout but inside it.
- A closed toggle opens when the pointer rests on it for 600 ms, and closes again if the drag is canceled.
- At the end of a line (and well before its start) the line turns upright: the block goes beside that one, in columns. This needs a page at least 480 px wide, and there are at most five columns. A column that loses its last block goes; with one left, its blocks are plain again.
- A table is entered only by blocks that may be in a cell. A block cannot go into itself.
- Near the edge the page scrolls, faster toward the edge.

### 7.4 Without a pointer

Mod-Shift with up and down, and the block menu. The rules are those of a drag: the block goes to the next place in reading order, through lists and out of containers.

### 7.5 Sorting

A list or container can be sorted from its menu, a table by a column (`sortTable`). Sorting uses the rules of the language, puts empty values last and keeps the order of equal ones. A table with merged rows is refused with a message. It is one undo step.

## 8. Focus

`editor.focus()` keeps the selection. `focus("start")` and `focus("end")` move the caret. A menu that is driven by the text leaves the focus there. A panel with a field takes it and gives it back; the words it is about stay marked meanwhile. Find stands over the top corner of the page and nothing moves for it; closing it leaves the match selected, without a toolbar over it. Editors on one page do not affect each other.

## 9. Times and distances

| What | Value |
| --- | --- |
| Drag starts | 4 px with a mouse, 8 px otherwise |
| Long press | 250 ms |
| Handle appears, disappears | 80 ms, 150 ms |
| Toolbar over a selection | 250 ms of rest |
| Tooltip | 500 ms for a resting mouse, at once when the keyboard moves to the control. Never for a finger or a pen, nor for a focus that a press or a closing menu gave; gone in the frame anything opens |
| Undo groups typing | 500 ms |
| `onChange` | After 400 ms of rest, at least every 5 s |
| Suggestions while typing | 800 ms |
| Find | 120 ms |
| Scrolling while dragging | 80 px from the edge, up to 1.2 px per ms |
