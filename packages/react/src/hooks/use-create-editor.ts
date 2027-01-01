import {
  createEditor,
  type EditorOptions,
  EN_FIRST,
  findLocale,
  type LocaleDefinition,
  type SatrainEditor,
  SatrainError,
} from "@satrain/core/lean";
import { type DependencyList, useEffect, useMemo, useRef } from "react";
import { useCatalogue } from "../context/catalogue.ts";
import { useImporters } from "../context/importers.ts";
import { useLocales } from "../context/locales.ts";
import { useServices } from "../context/services.ts";
import { useEarlyEffect } from "./use-early-effect.ts";

type Locales = Readonly<Record<string, LocaleDefinition>> | null;

/** `locale="ar"` is looked up in the table an ancestor provided (the full entry provides every built-in language). */
const definitionOf = (locale: EditorOptions["locale"], known: Locales): LocaleDefinition =>
  typeof locale === "object" ? locale : (findLocale(known, locale) ?? EN_FIRST);

const hintOf = ({ placeholder }: EditorOptions): string =>
  (typeof placeholder === "function" ? placeholder() : placeholder) ?? "";

/**
 * Create a stable editor instance. It is headless until `<EditorContent>` mounts it, so this is safe during
 * SSR and React StrictMode (double render/effect): destruction is deferred and canceled when the same
 * instance is immediately re-attached. A new instance is created only when `deps` change; until then the options are
 * read once, except `mode`, `locale` and `placeholder`, which can change at any time. With `existing`, that instance is used as it is: nothing is
 * created, and nothing is destroyed at the end.
 */
export function useCreateEditor(
  options: EditorOptions = {},
  deps: DependencyList = [],
  existing?: SatrainEditor,
): SatrainEditor {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const provided = useCatalogue();
  const importers = useImporters();
  const locales = useLocales();
  const services = useServices();
  const catalogue = options.catalogue ?? provided;
  if (!catalogue && !existing)
    throw new SatrainError(
      "E_FEATURE",
      "No feature catalogue: pass `catalogue` (see @satrain/core/profiles) or use the components from `@satrain/react`, which provide every built-in feature.",
    );
  const editor = useMemo(() => {
    if (existing || !catalogue) return existing as SatrainEditor; // as-ok: without a catalogue there is an existing one (checked above)
    // `onReady` is delivered after commit for the instance React actually keeps (StrictMode discards one render's instance).
    const { onReady: _deferred, ...rest } = optionsRef.current;
    const named = typeof rest.locale === "string" ? findLocale(locales, rest.locale) : undefined;
    return createEditor({
      ...rest,
      ...(named ? { locale: named } : {}),
      // Asked each time it is shown: a hint in the page's language follows the page.
      ...(rest.placeholder !== undefined ? { placeholder: () => hintOf(optionsRef.current) } : {}),
      catalogue,
      ...(importers && !rest.importers ? { importers } : {}),
      ...(services && !rest.services ? { services } : {}),
      syncAttach: rest.syncAttach ?? "onMount",
    });
    // biome-ignore lint/correctness/useExhaustiveDependencies: identity is controlled by the caller's `deps`
  }, deps);
  const live = useRef<SatrainEditor | null>(null);
  live.current = editor;
  const notified = useRef<SatrainEditor | null>(null);
  useEffect(() => {
    if (notified.current === editor || existing) return;
    notified.current = editor;
    optionsRef.current.onReady?.(editor);
  }, [editor, existing]);
  // The options that follow their prop. A page that changes its language keeps its editor, its caret, its undo history
  // and its open menus, and never shows a frame in two languages (EC-LOC-05).
  const hint = hintOf(options);
  const { locale } = options;
  useEarlyEffect(() => {
    if (!existing) editor.setLocale(definitionOf(locale, locales));
  }, [editor, existing, locale, locales]);
  useEarlyEffect(() => {
    if (!existing && editor.isMounted) editor.tiptap.view.setProps({}); // reads the hint again
  }, [editor, existing, hint]);
  // A page that turns read only keeps them too.
  const { mode } = options;
  useEffect(() => {
    if (mode && !existing) editor.setMode(mode);
  }, [editor, mode, existing]);
  useEffect(() => {
    if (existing) return;
    return () => {
      // Defer: StrictMode runs cleanup and immediately re-runs the effect with the same instance.
      queueMicrotask(() => {
        if (live.current !== editor) editor.destroy();
      });
    };
  }, [editor, existing]);
  useEffect(() => {
    if (existing) return;
    const e = editor;
    return () => {
      // Real unmount (no replacement instance): destroy on the next macrotask.
      setTimeout(() => {
        if (live.current === e && !e.isMounted) e.destroy();
      }, 0);
    };
  }, [editor, existing]);
  return editor;
}
