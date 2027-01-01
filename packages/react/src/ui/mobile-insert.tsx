import { asOneStep, type SatrainEditor } from "@satrain/core";
import { caretChain } from "../blocks/caret-block.ts";
import { availableItems, type BlockItem, groupItems, labelOf } from "../blocks/catalog.ts";
import { useEditorContext } from "../context/editor-context.tsx";
import { pickHandleTarget } from "../geometry/handle-anchor.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { Icon } from "./icon.tsx";
import type { MenuEntry } from "./menu.tsx";
import { MenuButton } from "./menu-button.tsx";

const LISTS: readonly string[] = ["bulletList", "orderedList", "taskList"];

/** A new block where the person is: the empty line they are on, or a new one below the block they are in. */
function insertHere(editor: SatrainEditor, item: BlockItem): void {
  asOneStep(editor, () => {
    const { parent } = editor.tiptap.state.selection.$from;
    const empty = parent.type.name === "paragraph" && parent.content.size === 0;
    const block = empty ? null : pickHandleTarget(caretChain(editor));
    const type = block?.node.type.name ?? "";
    const line = { type: "paragraph" } as const;
    const inList = type === "listItem" || type === "taskItem";
    if (block) {
      const made = editor.blocks.insert(
        (inList ? { type, content: [line] } : line) as never, // as-ok: the input of the block the caret is in
        { after: block.id as never }, // as-ok: an id read from the document
      )[0];
      const at = made ? editor.blocks.get(made) : null;
      if (!at) return;
      editor.selection.set(at.pos + (inList ? 2 : 1));
    }
    const ofList = caretChain(editor).some((b) => /^(list|task)Item$/.test(b.node.type.name));
    // An item is for words. Anything else ends the list here, and what follows is a list again.
    if (ofList && !LISTS.includes(item.id)) editor.commands.setParagraph();
    item.run(editor);
  });
}

/** `+` of the docked toolbar: everything that can be added, in a sheet. */
export function InsertButton(): React.JSX.Element {
  const { editor, ui } = useEditorContext();
  const slash = ui?.slash;
  // Read again when the caret moves: a table cell does not take every block.
  const items = useEditorState(
    editor,
    (e) => availableItems(e, slash),
    (a, b) => a.length === b.length && a.every((item, i) => item.id === b[i]?.id),
  );
  const entries = groupItems(items, slash?.order).flatMap(({ group, items: of }): MenuEntry[] => [
    { kind: "heading", id: `g-${group}`, label: editor.t.tx(`slash.group.${group}`) },
    ...of.map((item) => ({
      id: item.id,
      label: labelOf(editor, item),
      icon: item.glyph ?? <Icon name={item.icon} />,
    })),
  ]);
  return (
    <MenuButton
      label={editor.t.t("mobile.insert")}
      iconOnly
      itemRole="menuitem"
      className="satrain-insert"
      items={entries}
      onSelect={(id) => {
        const item = items.find((i) => i.id === id);
        if (item) insertHere(editor, item);
        return true;
      }}
    >
      <Icon name="plus" />
    </MenuButton>
  );
}
