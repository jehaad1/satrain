import {
  type ContentEngine,
  createContentEngine,
  type EditorOptions,
  type PresetName,
  readingFor,
  seededRng,
} from "@satrain/core";
import { useMemo } from "@shadow-js/core";
import { Dynamic, element } from "@shadow-js/web";
import { type Live, value } from "./shared.ts";

type Dir = "ltr" | "rtl";

/** A document to show without an editor. Use an engine for custom schema options. */
export interface ContentProps {
  readonly content: Live<NonNullable<EditorOptions["content"]>>;
  readonly contentType?: EditorOptions["contentType"];
  readonly preset?: PresetName;
  readonly engine?: ContentEngine;
  readonly dir?: Dir;
  readonly lang?: string;
  readonly className?: string;
  readonly theme?: "light" | "dark" | "system";
  readonly scale?: "page" | "text";
  readonly numerals?: "arab" | "latn";
}

/** Only normalized documents reach the HTML serializer. */
export function documentHtml(
  engine: ContentEngine,
  content: ContentProps["content"],
  type: ContentProps["contentType"],
  fallback: Dir | undefined,
): { html: string; dir: Dir | undefined } {
  const json = engine.load(value(content), type).json;
  const attrs = json["attrs"];
  const own = attrs && typeof attrs === "object" && "dir" in attrs ? attrs["dir"] : undefined;
  const dir = own === "rtl" || own === "ltr" ? own : fallback;
  return { dir, html: engine.toHTML(json, { reading: readingFor(dir) }) };
}

/** Display safe static HTML. Changes to the surrounding theme do not serialize the document again. */
export function Content(props: ContentProps): unknown {
  const engine = useMemo(
    () =>
      props.engine ?? createContentEngine({ preset: props.preset ?? "blocks", rng: seededRng(1) }),
  );
  const page = useMemo(() => documentHtml(engine(), props.content, props.contentType, props.dir));
  return element("div", {
    get class() {
      return ["satrain-root", "satrain-content", props.className].filter(Boolean).join(" ");
    },
    get dir() {
      return page().dir;
    },
    get lang() {
      return props.lang;
    },
    get "data-satrain-theme"() {
      return props.theme === "system" ? undefined : props.theme;
    },
    get "data-satrain-scale"() {
      return props.scale === "page" ? "page" : undefined;
    },
    get "data-satrain-numerals"() {
      return props.numerals === "arab" ? "arab" : undefined;
    },
    get children() {
      return Dynamic({
        component: "div",
        class: "satrain-prose",
        // The schema serializer produces all markup, including for text input.
        get innerHTML() {
          return page().html;
        },
      });
    },
  });
}
