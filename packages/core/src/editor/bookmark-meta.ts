import type { BookmarkResolver } from "../embeds-types.ts";
import { setAttrs } from "../features/media/attrs.ts";
import type { Kernel } from "../kernel/index.ts";
import type { NodeAttrSanitizer } from "../registry/types.ts";

/** Locate the bookmark for `url` (positions shift while the request is in flight): first match in the document. */
function waitingBookmark(kernel: Kernel, url: string): number | null {
  let found: number | null = null;
  kernel.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    const { attrs } = node;
    if (node.type.name === "bookmark" && attrs["url"] === url && attrs["fetchedAt"] === null)
      found = pos;
    return found === null && !node.isTextblock;
  });
  return found;
}

/** Ask the host about `url` and write the answer into its card. `false` when there is none, or the card is gone. */
export async function fillBookmark(
  deps: {
    readonly kernel: () => Kernel | null;
    readonly resolver: BookmarkResolver;
    readonly sanitizeBookmark: NodeAttrSanitizer | undefined;
  },
  url: string,
  signal: AbortSignal,
  pos?: number,
): Promise<boolean> {
  signal.throwIfAborted();
  const meta = await deps.resolver(url, { signal });
  const kernel = deps.kernel();
  if (!kernel) return false;
  const { doc, tr } = kernel.state;
  const still =
    pos !== undefined && pos < doc.content.size && doc.nodeAt(pos)?.attrs["url"] === url;
  const at = still ? pos : waitingBookmark(kernel, url);
  const node = at === null ? null : doc.nodeAt(at);
  if (at === null || node?.type.name !== "bookmark" || node.attrs["url"] !== url) return false;
  const next = (deps.sanitizeBookmark ?? ((a) => a))({
    ...node.attrs,
    title: meta?.title ?? null,
    description: meta?.description ?? null,
    image: meta?.image ?? null,
    favicon: meta?.favicon ?? null,
    siteName: meta?.siteName ?? null,
    fetchedAt: Date.now(),
  });
  setAttrs(tr, at, node.attrs, next);
  // Metadata arriving later is not an undo step of its own.
  kernel.dispatch(tr.setMeta("addToHistory", false));
  return meta !== null;
}
