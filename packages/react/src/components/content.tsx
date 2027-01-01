import {
  type AnyFeature,
  type ContentEngine,
  createContentEngine,
  type JSONObject,
  type PresetName,
  type Rng,
  readingFor,
  SatrainError,
  seededRng,
} from "@satrain/core/lean";
import type { ThemeName } from "../context/editor-context.tsx";

type Dir = "ltr" | "rtl";

/** An engine whose ids come from the document it renders: the same document is the same HTML, on every server. */
interface Renderer {
  render(content: JSONObject, dir: Dir | undefined): string;
}

/** The presets whose text is as large as a page's. */
// module-state-ok: immutable lookup, never mutated
export const PAGE: ReadonlySet<string> = new Set(["article", "blocks", "document"]);

// module-state-ok: cache of pure engines per catalogue (weakly held) and preset name (≤ 8 each); no editor state lives here
const engines = new WeakMap<readonly AnyFeature[], Map<string, Renderer>>();

function engineFor(preset: PresetName, catalogue: readonly AnyFeature[] | undefined): Renderer {
  if (!catalogue)
    throw new SatrainError(
      "E_FEATURE",
      "<Content> needs `engine` or `catalogue` (see @satrain/core/profiles); the `@satrain/react` entry supplies every built-in feature.",
    );
  let byPreset = engines.get(catalogue);
  if (!byPreset) {
    byPreset = new Map();
    engines.set(catalogue, byPreset);
  }
  let engine = byPreset.get(preset);
  if (!engine) {
    engine = createRenderer(preset, catalogue);
    byPreset.set(preset, engine);
  }
  return engine;
}

function createRenderer(preset: PresetName, catalogue: readonly AnyFeature[]): Renderer {
  let current: JSONObject | null = null;
  let rng: Rng | null = null;
  const e = createContentEngine({
    preset,
    catalogue,
    rng: () => {
      rng ??= seededRng(hash(JSON.stringify(current)));
      return rng();
    },
  });
  return {
    render(content, dir) {
      current = content;
      rng = null;
      return draw(e, content, dir);
    },
  };
}

/** The page of a document, with the pages of the cards in it. */
function draw(engine: ContentEngine, content: JSONObject, dir: Dir | undefined): string {
  return engine.toHTML(engine.load(content).json, {
    reading: (doc) => {
      const read = readingFor(dir)(doc);
      return (node) => {
        const { doc: card, preset } = node.attrs;
        if (node.type.name !== "island" || !card) return read(node);
        // A card shows its document as it stands in the editor, not the words of it in one line.
        const kind = /^[a-z]+$/.test(preset) ? preset : "comment"; // it goes into HTML as it is
        const page = PAGE.has(kind) ? ' data-satrain-scale="page"' : "";
        const inside = (): string =>
          `<div class="satrain-island__host"><div class="satrain-editor" data-preset="${kind}" data-frame="none"><div class="satrain-editor-body"><div class="satrain-root satrain-content"${page}><div class="satrain-prose">${draw(engine, card, dirOf(card) ?? dir)}</div></div></div></div></div>`;
        return {
          ...read(node),
          wrap: (html) => html.replace(/<div class="satrain-island__preview">[^<]*<\/div>/, inside),
        };
      };
    },
  });
}

/** FNV-1a: enough to tell two documents apart. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Props of {@link Content}. */
export interface ContentProps {
  /** Document JSON (as stored). Unknown/invalid parts are sanitized exactly as in the editor. */
  readonly content: JSONObject;
  readonly preset?: PresetName;
  /** Provide your own engine to render custom features. */
  readonly engine?: ContentEngine;
  /** The built-in features to render with (defaults to every one in the `@satrain/react` entry; required in the lean entry). */
  readonly catalogue?: readonly AnyFeature[];
  readonly className?: string;
  readonly theme?: ThemeName;
  /** The direction of what is around the text. Not needed for the text itself, which reads as in the editor. */
  readonly dir?: Dir;
  readonly lang?: string;
  /** Digits of ordered-list markers: `"arab"` shows ١. ٢. ٣. (display only). Default `"latn"`. */
  readonly numerals?: "latn" | "arab";
  /** `page` sets the text as large as the page presets of the editor do, for a published page. Default: `text`. */
  readonly scale?: "text" | "page";
  /**
   * Pre-rendered HTML of database blocks by `databaseId` (see `renderDatabaseHtml` in `@satrain/database`): each `database`
   * block of the document is filled with it, so a published page shows its tables without any client JavaScript. The
   * engine must have the `database` feature (`createContentEngine({ features: { database: true } })`). The HTML is trusted
   * as given: only pass output of `renderDatabaseHtml` (it escapes every cell).
   */
  readonly databases?: Readonly<Record<string, string>>;
  /** Called with the element once it is in the page. */
  readonly elementRef?: (el: HTMLDivElement | null) => void;
}

/**
 * Static, SSR/RSC-safe renderer: no editor, no hooks, no effects (≈ 0.07 ms / 0.8 KB per message).
 * Use it for chat history, comments, previews and published pages; mount an editor only on intent.
 */
export function Content({
  content,
  preset = "blocks",
  engine,
  catalogue,
  className,
  theme,
  dir,
  lang,
  numerals,
  scale,
  databases,
  elementRef,
}: ContentProps): React.JSX.Element {
  const way = dirOf(content) ?? dir;
  const html = fillDatabases(
    engine ? draw(engine, content, way) : engineFor(preset, catalogue).render(content, way),
    databases,
  );
  return (
    <div
      {...(elementRef ? { ref: elementRef } : {})}
      className={["satrain-root", "satrain-content", className].filter(Boolean).join(" ")}
      {...(theme && theme !== "system" ? { "data-satrain-theme": theme } : {})}
      {...(way ? { dir: way } : {})}
      {...(lang ? { lang } : {})}
      {...(numerals === "arab" ? { "data-satrain-numerals": "arab" } : {})}
      {...(scale === "page" ? { "data-satrain-scale": "page" } : {})}
    >
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: HTML is generated by the schema serializer from sanitized JSON */}
      <div className="satrain-prose" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

/** The direction a document says it has goes before that of the place it is shown in, as in the editor. */
function dirOf(content: JSONObject): Dir | undefined {
  const attrs = content["attrs"];
  const dir = typeof attrs === "object" && attrs && "dir" in attrs ? attrs["dir"] : null;
  return dir === "rtl" || dir === "ltr" ? dir : undefined;
}

/** Fill `<section … data-database-id="ID"></section>` placeholders, or the plain table a stored database has there (ids are schema-sanitized to `[A-Za-z0-9_.:-]`). */
function fillDatabases(html: string, databases: ContentProps["databases"]): string {
  if (!databases) return html;
  return html.replace(
    /<section((?:[^>"]|"[^"]*")*?) data-database-id="([A-Za-z0-9_.:-]{1,128})"((?:[^>"]|"[^"]*")*)>(?:<table>.*?<\/table>)?<\/section>/gs,
    (whole, a: string, id: string, b: string) => {
      const inner = Object.hasOwn(databases, id) ? databases[id] : undefined;
      return inner === undefined
        ? whole
        : `<section${a} data-database-id="${id}"${b}>${inner}</section>`;
    },
  );
}
