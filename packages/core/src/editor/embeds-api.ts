import type { BookmarkResolver } from "../embeds-types.ts";
import type { Emitter } from "../events/emitter.ts";
import type { EventMap } from "../events/types.ts";
import { insertBlocks } from "../features/behaviors/insert-blocks.ts";
import { resolveEmbed } from "../features/embed/providers.ts";
import { closeHistory, type Kernel } from "../kernel/index.ts";
import type { PolicyGuard } from "../policy/policy.ts";
import type { NodeAttrSanitizer } from "../registry/types.ts";

/** What can be made of a URL. */
export type LinkTarget = "embed" | "bookmark";

/** `editor.embeds`: URL → embed / bookmark conversion and bookmark metadata. */
export interface EmbedsApi {
  /** The URL belongs to an allow-listed provider (and the `embed` feature is on). */
  canEmbed(url: string): boolean;
  readonly canBookmark: boolean;
  /**
   * Replace the paragraph that consists only of the link in `range` with a block (one transaction; undo gives the
   * link back, EC-EMB-11). `false` when the range is not exactly such a paragraph.
   */
  convertLink(range: { readonly from: number; readonly to: number }, target: LinkTarget): boolean;
  /** Ask the UI for a URL, then insert (`urlPrompt` event; headless hosts handle the event themselves). */
  prompt(target: LinkTarget): void;
  /** Insert a block for `url` at the caret. */
  insert(target: LinkTarget, url: string): boolean;
  /** Re-fetch a bookmark's metadata (EC-EMB-08 "Retry"). Resolves `false` on failure. */
  refreshBookmark(pos: number): Promise<boolean>;
}

/** Inputs of {@link createEmbedsApi}. */
export interface EmbedsDeps {
  readonly kernel: () => Kernel | null;
  readonly features: ReadonlySet<string>;
  readonly resolver: BookmarkResolver | undefined;
  readonly sanitizeBookmark: NodeAttrSanitizer | undefined;
  readonly emitter: Emitter<EventMap>;
  readonly policy: PolicyGuard;
  readonly canEdit: () => boolean;
  readonly embedContext: () => {
    readonly parents?: readonly string[];
    readonly allowHosts?: readonly string[];
  };
  readonly message: () => string;
}

/** Build `editor.embeds`. Bookmark metadata is fetched through the host's resolver; failures keep the bare card. */
export function createEmbedsApi(deps: EmbedsDeps): { api: EmbedsApi; dispose(): void } {
  const controllers = new Set<AbortController>();
  const hasEmbed = deps.features.has("embed");
  const hasBookmark = deps.features.has("bookmark");

  /** Fill the card of `url` (the one at `pos`, or the first that waits for it) with what the host knows of the page. */
  const fetchInto = async (url: string, pos?: number): Promise<boolean> => {
    const { resolver } = deps;
    if (!resolver) return false;
    const controller = new AbortController();
    controllers.add(controller);
    try {
      const { fillBookmark } = await import("./bookmark-meta.ts");
      return await fillBookmark({ ...deps, resolver }, url, controller.signal, pos);
    } catch {
      if (!controller.signal.aborted)
        deps.emitter.emit("notice", {
          code: "bookmark.failed",
          message: deps.message(),
          level: "info",
        });
      return false;
    } finally {
      controllers.delete(controller);
    }
  };

  const blockFor = (kernel: Kernel, target: LinkTarget, url: string) => {
    const type = kernel.state.schema.nodes[target];
    return type?.createAndFill({ url }) ?? null;
  };

  /** Can this address be framed, and does the host allow it? */
  const mayEmbed = (url: string): boolean =>
    api.canEmbed(url) && deps.policy.check({ action: "embed", detail: url }) === true;

  const api: EmbedsApi = {
    canEmbed: (url) => hasEmbed && resolveEmbed(url, deps.embedContext()) !== null,
    canBookmark: hasBookmark,
    convertLink(range, target) {
      const kernel = deps.kernel();
      if (!kernel || !deps.canEdit() || !deps.features.has(target)) return false;
      const { doc } = kernel.state;
      if (range.from < 1 || range.to > doc.content.size) return false;
      const $from = doc.resolve(range.from);
      const para = $from.parent;
      if (
        para.type.name !== "paragraph" ||
        $from.parentOffset !== 0 ||
        para.content.size !== range.to - range.from
      )
        return false;
      const url = para.textContent;
      if (target === "embed" && !mayEmbed(url)) return false;
      const node = blockFor(kernel, target, url);
      if (!node) return false;
      kernel.dispatch(closeHistory(kernel.state.tr)); // the conversion is its own undo step
      const tr = kernel.state.tr.replaceWith($from.before(), $from.after(), node);
      if (!kernel.dispatch(tr)) return false;
      if (target === "bookmark") void fetchInto(url);
      return true;
    },
    prompt: (target) => deps.emitter.emit("urlPrompt", { target }),
    insert(target, url) {
      const kernel = deps.kernel();
      if (!kernel || !deps.canEdit() || !deps.features.has(target)) return false;
      if (target === "embed" && !mayEmbed(url)) return false;
      const node = blockFor(kernel, target, url);
      if (!node) return false;
      kernel.dispatch(closeHistory(kernel.state.tr));
      const ok = insertBlocks([node])(kernel.state, (tr) => {
        kernel.dispatch(tr);
      });
      if (ok && target === "bookmark") void fetchInto(url);
      return ok;
    },
    async refreshBookmark(pos) {
      const kernel = deps.kernel();
      const node = kernel?.state.doc.nodeAt(pos);
      const url = node?.type.name === "bookmark" ? node.attrs["url"] : null;
      if (typeof url !== "string") return false;
      return fetchInto(url, pos);
    },
  };
  return {
    api,
    dispose() {
      for (const c of controllers) c.abort();
      controllers.clear();
    },
  };
}
