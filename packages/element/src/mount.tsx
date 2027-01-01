import {
  builtinFeatureList,
  builtinImporters,
  builtinServices,
  EN_FIRST,
  FIRST_LOCALES,
  findLocale,
  type JSONObject,
  type LocaleDefinition,
  type PresetName,
  type SatrainEditor,
} from "@satrain/core";
import { createEditor } from "@satrain/core/lean";
import { Editor, type EditorSlot, type EditorSlots, measureFile } from "@satrain/react/plain";
import { useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Databases } from "./databases.tsx";
import { appearanceOf, LIVE, type MountOptions, type NodeSlot, type NodeSlots } from "./options.ts";
import { css, installStyles, loadLaterCss } from "./styles.ts";

export type { AppearanceOptions, MountOptions, NodeSlot, NodeSlots } from "./options.ts";
export { installStyles } from "./styles.ts";

/** What {@link mountEditor} gives back. */
export interface MountedEditor {
  /**
   * The editor. It is ready at once: read it, change it, listen to it. An option that is read when the editor is made (such
   * as `preset` or `features`) makes a new one with the same document, so ask for it each time instead of keeping it.
   */
  readonly editor: SatrainEditor;
  /** Change options. Only the ones you name change; `undefined` puts one back to its default. */
  update(options: MountUpdate): void;
  /** Take the editor off the page. What was typed last still reaches `onChange` first. Safe to call twice. */
  destroy(): void;
}

/** Options for {@link MountedEditor.update}. */
export type MountUpdate = { readonly [K in keyof MountOptions]?: MountOptions[K] | undefined };

/** The language of the page around `node`, when the editor speaks it. */
function localeAround(node: Element): string | undefined {
  const lang = node.closest("[lang]")?.getAttribute("lang") ?? undefined;
  return findLocale(FIRST_LOCALES, lang) ? lang : undefined;
}

function SlotNode({
  slot,
  editor,
}: {
  readonly slot: NodeSlot;
  readonly editor: SatrainEditor;
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const node = typeof slot === "function" ? slot(editor) : slot;
    box.append(node);
    return () => box.replaceChildren();
  }, [slot, editor]);
  return <div ref={ref} style={{ display: "contents" }} />;
}

function slotsOf(slots: NodeSlots | undefined): EditorSlots | undefined {
  if (!slots) return undefined;
  const wrap = (slot: NodeSlot): EditorSlot =>
    function Slot(editor: SatrainEditor) {
      return <SlotNode slot={slot} editor={editor} />;
    };
  return Object.fromEntries(
    Object.entries(slots)
      .filter(([, slot]) => slot)
      .map(([name, slot]) => [name, wrap(slot)]),
  );
}

/** Runs once the editor's surface is in the page. */
function Mounted({ onMount }: { readonly onMount: () => void }): null {
  const latest = useRef(onMount);
  latest.current = onMount;
  useEffect(() => latest.current(), []);
  return null;
}

/**
 * Put the whole editor into `target`: toolbar, menus, block handle, the bar above a phone's keyboard. No framework is
 * needed and none is assumed; the page's own content in `target` stays.
 *
 * @example
 * ```ts
 * import { mountEditor } from "@satrain/element";
 *
 * const mounted = mountEditor(document.body, {
 *   placeholder: "Write something",
 *   onChange: (change) => console.log(change.getJSON()),
 * });
 * mounted.update({ theme: "dark" });
 * mounted.destroy();
 * ```
 * @since 0.1.0
 */
export function mountEditor(target: HTMLElement, options: MountOptions = {}): MountedEditor {
  let current: MountOptions = options;
  let destroyed = false;
  let later: typeof SHADOW | null = null;
  if (options.styles !== false && !options.shadow) installStyles(target);

  const languageOf = (): string | LocaleDefinition | undefined => {
    const named = current.locale ?? localeAround(target);
    return typeof named === "string" ? (findLocale(FIRST_LOCALES, named) ?? named) : named;
  };
  const create = (content?: JSONObject): SatrainEditor => {
    const {
      mode,
      content: first,
      contentType,
      onMount: _drawn,
      databases: _late,
      ...rest
    } = current;
    const preset = rest.preset ?? "blocks";
    const locale = languageOf();
    return createEditor({
      // Every feature, with the words of the first paint; `<Editor>` brings the rest a moment later.
      catalogue: builtinFeatureList,
      importers: builtinImporters,
      services: builtinServices,
      ...rest,
      ...(locale ? { locale } : {}),
      ...(mode ? { mode } : {}),
      ...(content
        ? { content }
        : {
            ...(first === undefined ? {} : { content: first }),
            ...(contentType ? { contentType } : {}),
          }),
      preset,
      // On in a page, like tables (a comment has neither); a document that has one opens even where they are not offered.
      features: { ...(PAGES.has(preset) ? { database: true } : {}), ...rest.features },
      uploads: { measure: measureFile, ...rest.uploads },
      syncAttach: "onMount",
      // Read when they fire, so a new function takes effect without a new editor.
      onChange: (event) => current.onChange?.(event),
      onEvent: (name, payload) => current.onEvent?.(name, payload),
      onError: (error) => current.onError?.(error),
      onLoadIssues: (issues) => current.onLoadIssues?.(issues),
      onReady: (made) => current.onReady?.(made),
    });
  };

  let editor = create();
  const box = target.ownerDocument.createElement("div");
  box.setAttribute("data-satrain-mount", "");
  target.append(box);
  const root: Root = createRoot(box);

  const render = (): void => {
    const made = editor;
    const slots = slotsOf(current.slots);
    root.render(
      <Editor
        key={made.id}
        {...appearanceOf(current)}
        {...(current.preset ? { preset: current.preset } : {})}
        {...(slots ? { slots } : {})}
        {...(current.shadow ? { shadow: later ? later : SHADOW } : {})}
        editor={made}
      >
        {current.databases === undefined ? null : current.databases === false ? (
          <Databases off />
        ) : (
          <Databases {...current.databases} />
        )}
        <Mounted onMount={() => current.onMount?.(made)} />
      </Editor>,
    );
  };
  render();
  if (options.shadow)
    loadLaterCss().then(
      (text) => {
        later = { styles: [css, text] };
        if (!destroyed) render();
      },
      () => undefined,
    );

  return {
    get editor() {
      return editor;
    },
    update(next) {
      if (destroyed) return;
      const before = current;
      current = Object.fromEntries(
        Object.entries({ ...before, ...next }).filter(([, value]) => value !== undefined),
      ) as MountOptions; // as-ok: the entries of two option objects, without the unset ones
      const changed = Object.keys(next).filter(
        (key) => next[key as keyof MountOptions] !== before[key as keyof MountOptions], // as-ok: keys of the same object
      );
      if (changed.length === 0) return;
      const recreate = changed.some((key) => !LIVE.has(key));
      const replaced = changed.includes("content") && current.content !== undefined;
      if (recreate) {
        const old = editor;
        const { from, to } = old.selection.range();
        const focused = old.isFocused;
        old.flush();
        try {
          editor = create(replaced ? undefined : old.getJSON());
        } catch (error) {
          current = before; // an option that does not exist: the editor goes on with the ones it had
          throw error;
        }
        if (!replaced) editor.selection.set(from, to);
        if (focused) editor.focus();
        render();
        queueMicrotask(() => setTimeout(() => old.destroy(), 0));
        return;
      }
      if (replaced)
        editor.setContent(
          current.content ?? "",
          current.contentType ? { contentType: current.contentType } : {},
        );
      if (changed.includes("locale")) {
        const locale = languageOf();
        editor.setLocale(typeof locale === "object" ? locale : EN_FIRST);
      }
      if (changed.includes("mode")) editor.setMode(current.mode ?? "edit");
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      editor.flush();
      box.remove();
      // Not in this call: a framework may be in the middle of its own render when it takes the node away.
      queueMicrotask(() => {
        root.unmount();
        editor.destroy();
      });
    },
  };
}

// module-state-ok: immutable (the stylesheet as a stable reference, so the shadow root adopts it once)
const SHADOW: { readonly styles: readonly string[] } = { styles: [css] };
// module-state-ok: immutable lookup, never mutated
const PAGES: ReadonlySet<PresetName> = new Set(["blocks", "document", "article"]);
