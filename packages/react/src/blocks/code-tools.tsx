import { type BlockId, codeColorsChunk } from "@satrain/core";
import { useEffect, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { CopyButton } from "../ui/copy-button.tsx";
import { MenuButton } from "../ui/menu-button.tsx";

/** The language of code that has none: no colors, and no guess either. */
const PLAIN = "text";

/** The bar in the corner of a code block: its language and a way to copy it. */
export function CodeTools({
  block,
  active,
  typing,
}: {
  readonly block: HTMLElement;
  /** The caret is in it (a finger has no hover: the bar shows then). */
  readonly active: boolean;
  readonly typing: boolean;
}): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const t = (key: string): string => editor.t.tx(key);
  const [colors, setColors] = useState(() => codeColorsChunk.peek());
  useEffect(() => {
    if (!colors) codeColorsChunk.load().then(setColors, () => undefined);
  }, [colors]);
  const id = block.dataset["id"] as BlockId; // as-ok: the editor wrote it from the block's own id
  const now = useEditorState(editor, (e) => {
    const ref = e.blocks.get(id);
    if (!ref || !colors) return null;
    const own = typeof ref.attrs["language"] === "string" ? ref.attrs["language"] : null;
    const said = own ?? colors.guessLanguage(block.querySelector("code")?.textContent ?? "");
    return { own, name: colors.codeLanguage(said)?.name ?? (own && own !== PLAIN ? own : null) };
  });
  const editable = useEditorState(editor, (e) => e.isEditable, Object.is);
  if (!now || !colors) return null;
  const current = now.own ? (colors.codeLanguage(now.own)?.id ?? now.own) : "auto";
  const name = now.name ?? t("code.plain");
  const row = (value: string, label: string) => ({
    id: value,
    label,
    checked: value === current,
  });
  return (
    <div
      className="satrain-code__tools"
      contentEditable={false}
      data-active={active || undefined}
      data-typing={typing || undefined}
    >
      {editable ? (
        <MenuButton
          label={t("code.language")}
          className="satrain-code__languages"
          items={[
            row("auto", t("code.auto")),
            row(PLAIN, t("code.plain")),
            { kind: "separator", id: "languages" },
            ...colors.CODE_LANGUAGES.map(([value, label]) => row(value, label)),
          ]}
          onSelect={(value) => {
            editor.blocks.update(id, { attrs: { language: value === "auto" ? null : value } });
            return undefined;
          }}
        >
          <span>{name}</span>
        </MenuButton>
      ) : (
        <span className="satrain-code__language">{name}</span>
      )}
      <CopyButton
        text={() => block.querySelector("code")?.textContent ?? ""}
        label={editor.t.tx("code.copy")}
        done={editor.t.tx("code.copied")}
      />
    </div>
  );
}
