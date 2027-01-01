import { asBlockId, type SatrainEditor } from "@satrain/core";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { CalloutLook } from "./callout-look.tsx";
import { CodeTools } from "./code-tools.tsx";

/** The words of these tools, in their own chunk (hosts add a locale with `editor.t.extend`). */
// module-state-ok: immutable catalogue
const MESSAGES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: {
    "code.language": "Language",
    "code.auto": "Automatic",
    "code.plain": "Plain text",
    "code.copy": "Copy code",
    "code.copied": "Copied",
    "callout.look": "Callout icon",
    "callout.kinds": "Kind",
    "callout.info": "Info",
    "callout.tip": "Tip",
    "callout.success": "Success",
    "callout.warning": "Warning",
    "callout.danger": "Danger",
    "callout.neutral": "Plain",
    "callout.noIcon": "No icon",
    "callout.search": "Search emoji",
    "callout.none": "No emoji found",
  },
  ar: {
    "code.language": "لغة البرمجة",
    "code.auto": "تلقائي",
    "code.plain": "نص عادي",
    "code.copy": "انسخ الكود",
    "code.copied": "نسخ",
    "callout.look": "أيقونة التنبيه",
    "callout.kinds": "النوع",
    "callout.info": "معلومة",
    "callout.tip": "نصيحة",
    "callout.success": "نجاح",
    "callout.warning": "تحذير",
    "callout.danger": "خطر",
    "callout.neutral": "عادي",
    "callout.noIcon": "بلا أيقونة",
    "callout.search": "ابحث عن رمز",
    "callout.none": "لا توجد رموز بهذا الاسم",
  },
};

/** The code block the moving end of the selection is in, as it is drawn (EC-SEL-51: a line after it is not one). */
function codeAtCaret(editor: SatrainEditor): HTMLElement | null {
  if (!editor.isMounted) return null;
  const { $head } = editor.tiptap.state.selection;
  const el = $head.depth > 0 ? editor.tiptap.view.nodeDOM($head.before()) : null;
  return el instanceof HTMLElement && el.matches(".satrain-code") ? el : null;
}

/** The caret goes to the callout whose sign was pressed: closing the choice and typing writes there, not where it was. */
function caretInto(editor: SatrainEditor, icon: Element): void {
  const id = asBlockId(icon.closest<HTMLElement>("[data-id]")?.dataset["id"] ?? "");
  const pos = id ? editor.blocks.get(id)?.pos : undefined;
  const { doc, selection } = editor.tiptap.state;
  if (pos === undefined) return;
  const end = pos + (doc.nodeAt(pos)?.nodeSize ?? 0);
  if (selection.from < pos || selection.to > end) editor.selection.set(end - 2);
}

/**
 * The tools that live on a block: each code block gets its bar the first time it is wanted and keeps it (style shows
 * and hides it), and the sign of a callout opens the choice of signs.
 */
export function BlockTools({ first }: { readonly first: Element | null }): React.JSX.Element {
  const { editor, rootRef } = useEditorContext();
  editor.t.extend(MESSAGES);
  const isCode = (el: Element | null): el is HTMLElement => el?.matches(".satrain-code") === true;
  const [codes, setCodes] = useState<readonly HTMLElement[]>(isCode(first) ? [first] : []);
  const [sign, setSign] = useState<Element | null>(isCode(first) ? null : first);
  // The words come before the tools: keys put the bars away until the pointer moves again.
  const [typing, setTyping] = useState(false);
  const caret = useEditorState(editor, codeAtCaret, Object.is);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const add = (el: HTMLElement): void =>
      setCodes((now) => (now.includes(el) ? now : [...now.filter((c) => c.isConnected), el]));
    if (caret) add(caret);
    const at = (e: Event, selector: string): HTMLElement | null => {
      const [target] = e.composedPath();
      return target instanceof Element ? target.closest<HTMLElement>(selector) : null;
    };
    const onOver = (e: Event): void => {
      const code = at(e, ".satrain-code");
      if (code) add(code);
    };
    const onClick = (e: Event): void => {
      const icon = at(e, ".satrain-callout__icon");
      if (icon && editor.isEditable) setSign((now) => (now === icon ? null : icon));
    };
    const onKey = (e: KeyboardEvent): void => {
      if (at(e, ".satrain-prose") && !at(e, ".satrain-code__tools")) setTyping(true);
    };
    const onMove = (): void => setTyping(false);
    root.addEventListener("keydown", onKey);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerdown", onMove); // a finger does not move before it taps
    root.addEventListener("pointerover", onOver);
    root.addEventListener("click", onClick);
    return () => {
      root.removeEventListener("keydown", onKey);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onMove);
      root.removeEventListener("pointerover", onOver);
      root.removeEventListener("click", onClick);
    };
  }, [rootRef, editor, caret]);

  useEffect(() => {
    if (sign) caretInto(editor, sign);
  }, [sign, editor]);

  return (
    <>
      {codes.map((el) =>
        el.isConnected
          ? createPortal(
              <CodeTools block={el} active={el === caret} typing={typing} />,
              el,
              el.dataset["id"],
            )
          : null,
      )}
      {sign && editor.isEditable ? <CalloutLook icon={sign} onClose={() => setSign(null)} /> : null}
    </>
  );
}
