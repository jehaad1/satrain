import type { A11yIssue, SatrainEditor } from "@satrain/core";
import { useEffect, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { withAllMessages } from "../i18n/all-messages.ts";
import { SyncStatusIndicator } from "./together.tsx";

/** Word and character counts of plain text (locale-aware segmentation where the runtime provides it). */
export function countText(text: string, locale?: string): { words: number; characters: number } {
  const trimmed = text.trim();
  if (trimmed === "") return { words: 0, characters: 0 };
  const Segmenter = (
    Intl as unknown as {
      Segmenter?: new (
        l?: string,
        o?: { granularity: string },
      ) => { segment(s: string): Iterable<{ isWordLike?: boolean }> };
    }
  ).Segmenter;
  let words = 0;
  if (Segmenter) {
    for (const seg of new Segmenter(locale, { granularity: "word" }).segment(trimmed))
      if (seg.isWordLike) words++;
  } else {
    words = trimmed.split(/\s+/).length;
  }
  let characters = 0;
  const graphemes = Segmenter
    ? new Segmenter(locale, { granularity: "grapheme" }).segment(text)
    : null;
  if (graphemes) for (const _ of graphemes) characters++;
  else characters = [...text].length;
  return { words, characters };
}

/**
 * `read()`, again once the document settles, never on the keystroke path. The document itself is compared, not
 * `editor.version`: content the host loads without `emit` is no change to save, but it is another text.
 */
function useSettled<T>(editor: SatrainEditor, read: () => T, delayMs: number): T {
  const latest = useRef(read);
  latest.current = read;
  /** What the value on screen was read from: a long page is not read a second time for nothing. */
  const from = useRef<{ editor: SatrainEditor; doc: unknown } | null>(null);
  const [value, setValue] = useState(() => {
    from.current = { editor, doc: editor.tiptap.state.doc };
    return read();
  });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let { doc } = editor.tiptap.state;
    const off = editor.subscribe(() => {
      if (editor.tiptap.state.doc === doc) return; // selection-only transaction
      doc = editor.tiptap.state.doc;
      from.current = null;
      clearTimeout(timer);
      timer = setTimeout(() => setValue(latest.current()), delayMs);
    });
    if (from.current?.editor !== editor || from.current.doc !== doc) {
      from.current = { editor, doc };
      setValue(latest.current());
    }
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [editor, delayMs]);
  return value;
}

/** Debounced words/characters. Recomputed only after the document settles, never on the keystroke path. */
export function useCounts(
  editor: SatrainEditor,
  delayMs = 300,
): { words: number; characters: number } {
  return useSettled(editor, () => countText(editor.getText(), editor.locale), delayMs);
}

/** Accessibility lint count, recomputed only after the document settles (same cadence as the counts). */
export function useA11yIssues(editor: SatrainEditor, delayMs = 600): readonly A11yIssue[] {
  return useSettled(editor, () => editor.diagnostics.a11y(), delayMs);
}

/** Show what a finding is about: the caret goes there, a picture is selected with its tools. */
function showIssue(editor: SatrainEditor, issue: A11yIssue): void {
  editor.focus();
  if (issue.type === "image") editor.tiptap.commands.setNodeSelection(issue.pos);
  else editor.selection.set(issue.pos + 1);
  const dom = editor.tiptap.view.nodeDOM(issue.pos);
  if (dom instanceof Element) dom.scrollIntoView({ block: "center" });
}

/**
 * Footer with live counts (localized plurals). They are there to be read, and not said aloud after every pause in typing.
 * @example
 * ```tsx
 * import { StatusBar } from "@satrain/react";
 *
 * export const Footer = () => <footer><StatusBar /></footer>;
 * ```
 */
export function StatusBar(): React.JSX.Element {
  const { editor, classNames } = useEditorContext();
  const { words, characters } = useCounts(editor);
  const issues = useA11yIssues(editor);
  const t = withAllMessages(editor.t);
  const kinds = [...new Set(issues.map((i) => i.code))];
  const required = issues.some((i) => i.required);
  const next = useRef(0);
  /** One press, one finding: they are read again, because the page may have changed since they were counted. */
  const show = (): void => {
    const now = editor.diagnostics.a11y();
    const issue = now[next.current % Math.max(now.length, 1)];
    if (!issue) return;
    next.current = (next.current + 1) % now.length;
    showIssue(editor, issue);
  };
  return (
    <div
      className={["satrain-status", classNames?.statusBar].filter(Boolean).join(" ")}
      translate="no"
    >
      <span>{t.t("status.words", { count: words })}</span>
      <span>{t.t("status.characters", { count: characters })}</span>
      {issues.length > 0 ? (
        <button
          type="button"
          className="satrain-status__a11y"
          onClick={show}
          data-required={required ? "" : undefined}
          title={[
            ...kinds.map((k) => t.t(`a11y.${k}`)),
            ...(required ? [t.t("a11y.required")] : []),
          ].join("\n")}
        >
          {t.t("status.a11y", { count: issues.length })}
        </button>
      ) : null}
      {editor.sync ? <SyncStatusIndicator /> : null}
    </div>
  );
}
