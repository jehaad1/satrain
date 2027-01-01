import { createContentEngine, seededRng } from "@satrain/core";
import { ssrElement } from "@shadow-js/web/server";
import { documentHtml } from "./content.ts";
import { type EditorProps, initial } from "./options.ts";

export { Content, type ContentProps } from "./content.ts";
export type { EditorProps } from "./options.ts";
export type { EditorRef } from "./shared.ts";
export { useEditorState } from "./state.ts";

/** Render one claimable host. Its static children live until the editing surface is ready. */
export function Editor(props: EditorProps = {}): unknown {
  const options = initial(props);
  const {
    preset = "blocks",
    theme,
    toolbar,
    mobileToolbar,
    frame,
    width,
    statusBar,
    classNames,
  } = options;
  const page = preset === "blocks" || preset === "article" || preset === "document";
  const engine = createContentEngine({
    ...options,
    preset,
    rng: seededRng(1),
    features: { ...(page ? { database: true } : {}), ...options.features },
  });
  const locale = engine.compiled.locale;
  const { dir, html } = documentHtml(
    engine,
    options.content ?? { type: "doc", content: [{ type: "paragraph" }] },
    options.contentType,
    options.dir === "auto" ? locale.dir : (options.dir ?? locale.dir),
  );
  const prose = ssrElement("div", {
    class: ["satrain-prose", options.attributes?.["class"]],
    dir,
    lang: locale.id,
    "data-satrain-ssr": "",
    innerHTML: html,
  });
  const body = ssrElement("div", { class: ["satrain-editor-body", classNames?.content] }, prose);
  const tools = toolbar ?? (preset === "document" && mobileToolbar !== true);
  const shell = ssrElement(
    "div",
    {
      class: ["satrain-editor", classNames?.editor],
      "data-preset": preset,
      "data-frame": frame ?? (page ? "page" : "box"),
      "data-width": width === "default" ? undefined : width,
    },
    [
      tools
        ? ssrElement(
            "div",
            { class: "satrain-toolbar", "aria-hidden": "true" },
            ssrElement("span", { class: "satrain-btn" }),
          )
        : null,
      body,
      statusBar
        ? ssrElement("div", { class: "satrain-status", "aria-hidden": "true" }, "\u00a0")
        : null,
    ],
  );
  const root = ssrElement(
    "div",
    {
      class: ["satrain-root", options.className, classNames?.root],
      dir,
      "data-satrain-scale": page ? "page" : undefined,
      "data-satrain-theme": theme === "system" ? undefined : theme,
      "data-satrain-numerals": options.numerals === "arab" ? "arab" : undefined,
    },
    shell,
  );
  return ssrElement("div", null, root, true);
}
