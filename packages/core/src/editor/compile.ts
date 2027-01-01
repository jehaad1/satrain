import { createDatabaseRegistry, type DatabaseRegistry } from "../features/database/registry.ts";
import { createIslandRegistry, type IslandRegistry } from "../features/island/registry.ts";
import { createUploadBridge, type UploadBridge } from "../features/media/bridge.ts";
import { SYSTEM_FEATURE_DEFS, SYSTEM_FEATURES } from "../features/system.ts";
import { detectEnv } from "../headless/env.ts";
import { EN_FIRST } from "../i18n/first.ts";
import { resolveLocale } from "../i18n/resolve.ts";
import { createTranslator, type Translator, type TranslatorState } from "../i18n/translator.ts";
import type { LocaleDefinition } from "../i18n/types.ts";
import { createIdGenerator } from "../ids/generate.ts";
import { type Logger, type Rng, silentLogger, systemRng } from "../internal/env.ts";
import { SatrainError } from "../internal/errors.ts";
import type { BlockNoteImport } from "../io/blocknote.ts";
import type { reconcileDocs } from "../io/lossless/reconcile.ts";
import { buildSchema, type KernelExtension, type Schema } from "../kernel/index.ts";
import { createShortcutRouting } from "../kernel/shortcuts.ts";
import {
  createRoutedKeymap,
  type KeymapRegistry,
  type ShortcutOverrides,
} from "../registry/keymap/registry.ts";
import { PRESETS, type PresetName } from "../registry/presets.ts";
import { type Resolved, resolveFeatures } from "../registry/resolve.ts";
import { createServices, type EditorServices } from "../registry/services.ts";
import type {
  AnyFeature,
  BlockAttrKey,
  Env,
  FeatureContext,
  FeaturesConfig,
  MarkAttrSanitizer,
  NodeAttrSanitizer,
  PresetDefinition,
  SelectionContexts,
} from "../registry/types.ts";
import { type AttrDefaults, attrDefaults } from "../schema/compact-json.ts";
import { type Limits, resolveLimits } from "../schema/limits.ts";
import type { Migration } from "../schema/migrate.ts";
import type { Sanitizers } from "../schema/normalize.ts";

/** Options that determine the *schema* (shared by editors and headless content engines). */
export interface SchemaOptions {
  /** Which features are on to begin with. Default: `blocks`. */
  readonly preset?: PresetName | PresetDefinition;
  /** Turn single features on or off, or set their options, on top of the preset. */
  readonly features?: FeaturesConfig;
  /** Your own features (`defineFeature`, `defineNestedEditorBlock`). */
  readonly extend?: readonly AnyFeature[];
  /**
   * The built-in features a preset may use. `createEditor` from `@satrain/core` fills in every built-in feature; the
   * lean entry (`@satrain/core/lean`) takes exactly the ones you pass (see `@satrain/core/profiles`), so a chat box does
   * not ship tables. The document root, paragraphs, ids and block attributes are always present.
   */
  readonly catalogue?: readonly AnyFeature[];
  /** Raw engine extensions appended after features (escape hatch). */
  readonly extensions?: readonly KernelExtension[];
  /** Largest document, deepest nesting and other guards. */
  readonly limits?: Partial<Limits>;
  /** The DOM document to use when there is no global one (tests, servers). */
  readonly document?: Document | null;
  /** Locale for feature-provided defaults (placeholder text …). */
  readonly locale?: string | LocaleDefinition;
  /** Random source for block ids (tests). */
  readonly rng?: Rng;
  /** Where warnings go. Default: nowhere. */
  readonly logger?: Logger;
  /**
   * Other keys for shortcuts, by the ids of `editor.keymap.list()`, or `false` to turn one off:
   * `{ "bold.toggleBold": "Mod-Shift-b", "behaviors.duplicateBlock": false }`. Later: `editor.keymap.override(id, keys)`.
   */
  readonly shortcuts?: ShortcutOverrides;
  /** Throw on unmet feature requirements instead of auto-disabling dependents. */
  readonly strict?: boolean;
  /**
   * Extra or replacement document migrations keyed by the *source* schema version (`n → n + 1`), for hosts whose own
   * features changed shape. A migration that throws leaves the document untouched and opens it read-only (EC-LOD-09).
   */
  readonly migrations?: Readonly<Record<number, Migration>>;
  /**
   * Importers for other document formats, keyed by `contentType` (today: `blocknote`, the JSON of BlockNote), and the
   * Markdown sidecar reconciler. The full entries (`@satrain/core`, `@satrain/react`) install the reconciler; the lean entries
   * ship none, so a chat box does not carry them: pass `importers: { blocknote: importBlockNote }` to enable a converter.
   */
  readonly importers?: ContentImporters;
}

/** Converters from other formats to a Satrain document (see {@link SchemaOptions.importers}). */
export interface ContentImporters {
  readonly blocknote?: (input: unknown) => BlockNoteImport;
  /**
   * Re-attach the exact blocks of a Satrain Markdown sidecar to Markdown that was edited outside Satrain. The
   * full entries install it; without it such Markdown imports as portable Markdown and says so (`sidecar-reconcile-unavailable`).
   */
  readonly reconcile?: typeof reconcileDocs;
}

/** Everything derived from {@link SchemaOptions}. */
export interface Compiled {
  readonly resolved: Resolved;
  readonly extensions: readonly KernelExtension[];
  readonly schema: Schema;
  readonly sanitizers: Sanitizers;
  readonly defaults: AttrDefaults;
  readonly limits: Limits;
  readonly env: Env;
  /** Always speaks the current language. */
  readonly translator: Translator;
  /** The translator of the current language: another object after {@link Compiled.setLocale}. */
  readonly speaking: Translator;
  /** The current language. */
  readonly locale: LocaleDefinition;
  /** Change the language of everything that asks {@link Compiled.translator} (and `ctx.t`, `ctx.lang`). */
  setLocale(locale: LocaleDefinition): void;
  readonly keymap: KeymapRegistry;
  readonly newId: () => string;
  /** Per-editor island registry (embedded editors). */
  readonly islands: IslandRegistry;
  /** The engine services the enabled features provided (`editor.uploads`, `editor.embeds`). */
  readonly services: EditorServices;
  readonly databases: DatabaseRegistry;
  readonly uploads: UploadBridge;
  /** Options of the `embed` feature (Twitch parents, allow-list) for UI-side URL checks. */
  readonly embedOptions: {
    readonly parents?: readonly string[];
    readonly allowHosts?: readonly string[];
  };
  readonly features: ReadonlyMap<string, AnyFeature>;
  /** The features this schema was built from (system features plus `options.catalogue`). */
  readonly catalogue: readonly AnyFeature[];
  /** Selection contexts provided by the enabled features. */
  readonly selectionContexts: SelectionContexts;
  /** Merged feature messages keyed by locale. */
  readonly messages: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

function collectBlockTypes(resolved: Resolved): Map<string, BlockAttrKey[]> {
  const blockTypes = new Map<string, BlockAttrKey[]>();
  for (const { def } of resolved.features) {
    const decl = def.blockAttrs;
    if (!decl) continue;
    for (const type of decl.types) {
      const keys = blockTypes.get(type) ?? [];
      for (const key of decl.keys) if (!keys.includes(key)) keys.push(key);
      blockTypes.set(type, keys);
    }
  }
  return blockTypes;
}

/** The requested language tag of a locale option. */
function langOf(locale: string | LocaleDefinition | undefined): string {
  return typeof locale === "object" ? (locale.intl ?? locale.id) : (locale ?? "en");
}

/** Register a feature's attribute sanitizers (static, or derived from its resolved options). */
function collectSanitizers(
  declared: AnyFeature["sanitize"],
  ctx: FeatureContext<object>,
  nodes: Map<string, NodeAttrSanitizer>,
  marks: Map<string, MarkAttrSanitizer>,
): void {
  const sanitize = typeof declared === "function" ? declared(ctx) : declared;
  for (const [name, fn] of Object.entries(sanitize?.nodes ?? {})) nodes.set(name, fn);
  for (const [name, fn] of Object.entries(sanitize?.marks ?? {})) marks.set(name, fn);
}

/** The embed feature's resolved options, with the page hostname as the default Twitch parent. */
function embedOptionsOf(
  resolved: Resolved,
  env: Env,
): { readonly parents?: readonly string[]; readonly allowHosts?: readonly string[] } {
  const found = resolved.features.find((f) => f.def.id === "embed");
  const o = (found?.options ?? {}) as {
    parents?: readonly string[] | null;
    allowHosts?: readonly string[];
  }; // as-ok: EmbedOptions
  const host = env.document?.defaultView?.location.hostname;
  return { parents: o.parents ?? (host ? [host] : []), allowHosts: o.allowHosts ?? [] };
}

/** Resolve features and build the schema. Pure given the options; throws `SatrainError("E_FEATURE")` on bad config. */
export function compile(options: SchemaOptions = {}): Compiled {
  const preset =
    typeof options.preset === "object"
      ? options.preset
      : (PRESETS[options.preset ?? "blocks"] ??
        (() => {
          throw new SatrainError("E_FEATURE", `Unknown preset "${String(options.preset)}".`);
        })());
  if (options.catalogue === undefined && preset.features.length > 0 && !options.extend?.length)
    throw new SatrainError(
      "E_FEATURE",
      `Preset "${preset.id}" needs its features: import createEditor from "@satrain/core" (every built-in feature) or pass \`catalogue\` (see "@satrain/core/profiles").`,
    );
  const catalogue = new Map<string, AnyFeature>(
    [...SYSTEM_FEATURE_DEFS, ...(options.catalogue ?? [])].map((f) => [f.id, f]),
  );
  for (const f of options.extend ?? []) catalogue.set(f.id, f);
  const resolved = resolveFeatures({
    preset,
    catalogue,
    system: SYSTEM_FEATURES,
    ...(options.features
      ? { features: options.features as Record<string, boolean | Record<string, unknown>> }
      : {}),
    ...(options.extend ? { extend: options.extend } : {}),
    ...(options.strict !== undefined ? { strict: options.strict } : {}),
  });

  const blockTypes = collectBlockTypes(resolved);
  const enabled = new Set(resolved.features.map((f) => f.def.id));
  const newId = createIdGenerator(options.rng ?? systemRng());
  const islands = createIslandRegistry();
  const databases = createDatabaseRegistry();
  const uploads = createUploadBridge();
  const services = createServices();
  const env = detectEnv(
    options.document !== undefined ? { document: options.document } : undefined,
  );
  const logger = options.logger ?? silentLogger;

  let locale = resolveLocale(options.locale);
  // English all the same, and somebody should know why the page is not in the language it was told.
  if (typeof options.locale === "string" && !/^en\b/i.test(options.locale))
    logger.warn(
      `No language "${options.locale}" here: the editor speaks English. Pass a definition (\`locale: LOCALES.ar\`).`,
    );
  // Every feature's messages are known before the first one builds: some read their words right there.
  const messages: Record<string, Record<string, string>> = {};
  for (const { def } of resolved.features)
    for (const [id, tree] of Object.entries(def.messages ?? {})) {
      messages[id] ??= {};
      Object.assign(messages[id], tree);
    }
  const shared: TranslatorState = { added: {} };
  const speak = (next: LocaleDefinition): Translator =>
    createTranslator(next, EN_FIRST, messages[next.id], shared);
  const holder: { t: Translator; lang: string } = {
    t: speak(locale),
    lang: langOf(options.locale),
  };
  // Handed on with `shared` when the language changes.
  for (const words of new Set(resolved.features.map((f) => f.def.words)))
    if (words) holder.t.extend(words);
  // Features keep this one for as long as the editor lives; it answers in the language of the moment.
  const translator = new Proxy<Translator>(holder.t, {
    get: (_, key) => Reflect.get(holder.t, key),
  });
  const keymap = createRoutedKeymap(env.isMac, options.shortcuts);
  const shortcuts = createShortcutRouting(keymap);
  const extensions: KernelExtension[] = [];
  const nodeSanitizers = new Map<string, NodeAttrSanitizer>();
  const markSanitizers = new Map<string, MarkAttrSanitizer>();
  for (const { def, options: featureOptions } of resolved.features) {
    const ctx: FeatureContext<object> = {
      t: translator,
      options: featureOptions,
      env,
      logger,
      blockTypes,
      enabled,
      newId,
      islands,
      databases,
      uploads,
      services,
      get lang() {
        return holder.lang;
      },
    };
    for (const [name, spec] of Object.entries(def.keymap ?? {})) {
      keymap.add({
        id: `${def.id}.${name}`,
        keys: spec.keys,
        description: spec.description,
        stage: spec.stage ?? 6,
        ...(spec.contexts ? { contexts: spec.contexts } : {}),
        command: spec.command,
        source: def.id,
      });
    }
    extensions.push(...def.extensions(ctx).map((e) => shortcuts.wrap(e, def.id)));
    collectSanitizers(def.sanitize, ctx, nodeSanitizers, markSanitizers);
  }
  extensions.push(...(options.extensions ?? []).map(shortcuts.adopt));
  extensions.push(...shortcuts.extensions);
  const schema = buildSchema(extensions);
  return {
    resolved,
    extensions,
    schema,
    sanitizers: { nodes: nodeSanitizers, marks: markSanitizers },
    defaults: attrDefaults(schema),
    limits: resolveLimits(options.limits),
    env,
    translator,
    get speaking() {
      return holder.t;
    },
    get locale() {
      return locale;
    },
    setLocale: (next) => {
      locale = next;
      holder.t = speak(next);
      holder.lang = langOf(next);
    },
    keymap,
    newId,
    islands,
    databases,
    uploads,
    services,
    embedOptions: embedOptionsOf(resolved, env),
    features: new Map(resolved.features.map((f) => [f.def.id, f.def])),
    catalogue: [...catalogue.values()],
    selectionContexts: Object.assign({}, ...resolved.features.map((f) => f.def.selectionContexts)),
    messages,
  };
}
