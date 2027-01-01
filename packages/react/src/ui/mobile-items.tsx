import type { ActiveState, SatrainEditor } from "@satrain/core";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { ColorsMenu, TurnIntoMenu } from "./format-menus.tsx";
import { MediaTools } from "./media-tools.tsx";
import { IconButton, Separator } from "./primitives.tsx";
import { CellColor, TABLE_ACTION_GROUPS } from "./table-controls.tsx";
import { TOOLBAR_ITEMS, type ToolbarItemId, type ToolbarMenuId } from "./toolbar-items.ts";

type Item = Exclude<ToolbarItemId, ToolbarMenuId>;
/** A button, a menu, or a space between two groups. */
type Slot = Item | "turnInto" | "colors" | "indent" | "outdent" | "|";

// module-state-ok: immutable item tables
/** The tools for a caret in text, in their order. */
export const TEXT: readonly Slot[] = [
  "turnInto",
  "bold",
  "italic",
  "underline",
  "colors",
  "|",
  "bulletList",
  "orderedList",
  "taskList",
  "outdent",
  "indent",
  "|",
  "link",
  "|",
  "undo",
  "redo",
];
// module-state-ok: immutable item tables
/** The tools for selected words, in their order. */
export const SELECTION: readonly Slot[] = [
  "turnInto",
  "bold",
  "italic",
  "underline",
  "colors", // the same place as without a selection: nothing moves under the finger
  "strike",
  "code",
  "|",
  "link",
  "comment",
  "|",
  "undo",
  "redo",
];

/** What a press on a control does, with the focus left in the text. */
export type Run = (fn: () => void) => {
  readonly onMouseDown: (e: { preventDefault(): void }) => void;
  readonly onClick: () => void;
};

/** The block in an item of a list can go deeper or come out; elsewhere the paragraph itself is moved in. */
function pressTab(editor: SatrainEditor, shiftKey: boolean): void {
  const { view } = editor.tiptap;
  const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, cancelable: true });
  view.someProp("handleKeyDown", (handle) => handle(view, event) || undefined);
}

/** The row for text: a caret or selected words. */
export function ItemRow({
  items,
  editor,
  state,
  openLink,
  run,
}: {
  readonly items: readonly Slot[];
  readonly editor: SatrainEditor;
  readonly state: ActiveState;
  readonly openLink: () => void;
  readonly run: Run;
}): React.JSX.Element {
  let sep = 0;
  return (
    <>
      {items.map((id) => {
        if (id === "|") return <Separator key={`sep-${sep++}`} />;
        if (id === "turnInto") return <TurnIntoMenu key={id} compact />;
        if (id === "colors")
          return editor.features.has("textColor") || editor.features.has("highlight") ? (
            <ColorsMenu key={id} />
          ) : null;
        if (id === "indent" || id === "outdent")
          return editor.features.has("behaviors") ? (
            <IconButton
              key={id}
              icon={id}
              mirror
              label={editor.t.t(`mobile.${id}`)}
              {...run(() => pressTab(editor, id === "outdent"))}
            />
          ) : null;
        const spec = TOOLBAR_ITEMS[id];
        if (!editor.features.has(spec.feature)) return null;
        const disabled = spec.can ? !spec.can(editor, state) : false;
        return (
          <IconButton
            key={id}
            icon={spec.icon}
            label={editor.t.t(spec.label)}
            {...(spec.pressed ? { pressed: spec.pressed(state) } : {})}
            {...(spec.mirror ? { mirror: true } : {})}
            aria-disabled={disabled}
            {...run(() => {
              if (disabled) return;
              spec.run(editor, { openLink });
              if (id !== "link") editor.focus();
            })}
          />
        );
      })}
    </>
  );
}

/** The row for a caret in a table, or several cells. */
export function TableItems({
  editor,
  state,
  run,
}: {
  readonly editor: SatrainEditor;
  readonly state: ActiveState;
  readonly run: Run;
}): React.JSX.Element {
  const ctx = useEditorState(editor, (e) => e.selection.table());
  const history = editor.features.has("history");
  return (
    <>
      {TABLE_ACTION_GROUPS.map((group, g) => (
        <span key={group[0]?.id} className="satrain-toolbar-group" role="presentation">
          {g > 0 ? <Separator /> : null}
          {group.map((a) => {
            const disabled = ctx && a.enabled ? !a.enabled(ctx) : false;
            return (
              <IconButton
                key={a.id}
                icon={a.icon}
                {...(a.mirror ? { mirror: true } : {})}
                label={editor.t.t(a.label)}
                {...(ctx && a.pressed ? { pressed: a.pressed(ctx) } : {})}
                aria-disabled={disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (disabled) return;
                  a.run(editor);
                  editor.focus();
                }}
              />
            );
          })}
        </span>
      ))}
      {ctx?.ui.colors ? (
        <CellColor editor={editor} background={ctx.background} onOpen={() => undefined} />
      ) : null}
      {history ? (
        <>
          <Separator />
          {(["undo", "redo"] as const).map((id) => {
            const spec = TOOLBAR_ITEMS[id];
            const disabled = spec.can ? !spec.can(editor, state) : false;
            return (
              <IconButton
                key={id}
                icon={spec.icon}
                label={editor.t.t(spec.label)}
                {...(spec.mirror ? { mirror: true } : {})}
                aria-disabled={disabled}
                {...run(() => {
                  if (disabled) return;
                  spec.run(editor, { openLink: () => undefined });
                  editor.focus();
                })}
              />
            );
          })}
        </>
      ) : null}
    </>
  );
}

/** The row for one thing selected as a whole: the tools of a picture, a video, a sound or a file; elsewhere only delete. */
export function WholeItems({
  editor,
  run,
  onBusy,
}: {
  readonly editor: SatrainEditor;
  readonly run: Run;
  readonly onBusy: (busy: boolean) => void;
}): React.JSX.Element {
  const media = useEditorState(editor, (e) => e.selection.media());
  if (media) return <MediaTools editor={editor} media={media} docked onBusy={onBusy} />;
  return (
    <IconButton
      icon="trash"
      label={editor.t.t("upload.remove")}
      {...run(() => {
        editor.commands.deleteSelection();
        editor.focus();
      })}
    />
  );
}
