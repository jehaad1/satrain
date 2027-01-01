import { useEditorContext } from "../context/editor-context.tsx";
import { useActiveState } from "../hooks/use-editor-state.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { Icon, type IconName } from "./icon.tsx";
import { MenuButton } from "./menu-button.tsx";

type Level = 1 | 2 | 3 | 4 | 5 | 6;

const iconOf = (level: Level): IconName =>
  level === 1 ? "heading" : level === 2 ? "heading-2" : "heading-3";

/** Block-type picker: text and heading levels. */
export function HeadingMenu({
  levels = [1, 2, 3],
  tabIndex,
}: {
  readonly levels?: readonly Level[];
  readonly tabIndex?: number;
}): React.JSX.Element {
  const { editor } = useEditorContext();
  const state = useActiveState();
  const t = withAllMessages(editor.t);
  // never-here: block.failed block.reload block.copyData block.mention block.date block.emoji (no type of block)
  const current = state.headingLevel
    ? t.t("block.heading", { level: state.headingLevel })
    : state.blockType !== "paragraph" && t.has(`block.${state.blockType}`)
      ? t.tx(`block.${state.blockType}`)
      : t.t("block.paragraph");
  return (
    <MenuButton
      label={current}
      {...(tabIndex === undefined ? {} : { tabIndex })}
      items={[
        {
          id: "p",
          label: t.t("block.paragraph"),
          icon: <Icon name="paragraph" />,
          checked: state.blockType === "paragraph",
        },
        ...levels.map((level) => ({
          id: `h${level}`,
          label: t.t("block.heading", { level }),
          icon: <Icon name={iconOf(level)} />,
          checked: state.headingLevel === level,
        })),
      ]}
      onSelect={(id) => {
        const level = levels.find((l) => `h${l}` === id);
        if (level) editor.commands.setHeading({ level });
        else editor.commands.setParagraph();
        return true;
      }}
    >
      <span className="satrain-toolbar-kind">{current}</span>
    </MenuButton>
  );
}
