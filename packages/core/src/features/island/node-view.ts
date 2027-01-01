import { closeHistory, type ProseNode } from "../../kernel/index.ts";
import type { DomNodeView } from "../toggle/node-view.ts";
import { type FrameViewProps, frameView } from "./frame.ts";
import type { IslandAttrs, IslandHost, IslandRegistry, NestedBlockConfig } from "./registry.ts";

const str = (value: unknown): string | null => (typeof value === "string" ? value : null);

const attrsOf = (node: ProseNode, fallbackPreset: string): IslandAttrs => ({
  id: str(node.attrs["id"]),
  doc: (node.attrs["doc"] as IslandAttrs["doc"]) ?? null, // as-ok: sanitized on load
  docId: str(node.attrs["docId"]),
  title: str(node.attrs["title"]),
  preview: str(node.attrs["preview"]),
  preset: str(node.attrs["preset"]) ?? fallbackPreset,
  label: str(node.attrs["label"]),
});

/** Plain text of a child document, for the preview and static exports (never executes or renders anything). */
export function previewText(doc: unknown, limit = 500): string {
  const out: string[] = [];
  let size = -1;
  const walk = (node: unknown, depth: number): void => {
    if (depth > 64 || size > limit || !node || typeof node !== "object") return;
    const n = node as { text?: unknown; content?: unknown };
    if (typeof n.text === "string") {
      out.push(n.text);
      size += n.text.length + 1;
    }
    if (Array.isArray(n.content)) for (const c of n.content) walk(c, depth + 1);
  };
  walk(doc, 0);
  return out.join(" ").slice(0, limit);
}

/**
 * Editing view of an island: the shared frame (`frame.ts`) around a child editor the UI layer mounts. Until then a text
 * preview is shown.
 */
export function islandView(
  props: FrameViewProps,
  registry: IslandRegistry,
  label: () => string,
  config: NestedBlockConfig,
): DomNodeView {
  const held: HTMLElement[] = []; // islands made inert because this one is selected as a node
  const release = (): void => {
    for (const el of held.splice(0)) el.inert = false;
  };
  return frameView<IslandHost, Pick<IslandHost, OwnKeys>>(props, registry, {
    name: "satrain-island",
    holder: "preview",
    sync({ dom, node }, preview) {
      const a = attrsOf(node(), config.preset);
      dom.setAttribute("aria-label", a.label ?? label());
      dom.dataset["preset"] = a.preset;
      if (config.block !== "island") dom.dataset["nested"] = config.block;
      preview.textContent =
        config.storage === "attr" ? previewText(a.doc) : (a.title ?? a.preview ?? "");
    },
    own({ host, node, edit }) {
      // Once the person is inside this island the DOM selection lives in its own editor: the others can take clicks again.
      host.addEventListener("focusin", release);
      return {
        config,
        attrs: () => attrsOf(node(), config.preset),
        onEnter: null,
        reveal: null,
        setDoc: (doc, options) =>
          edit((tr, pos, now) => {
            tr.setNodeMarkup(pos, undefined, { ...now.attrs, doc });
            return options?.undoable ? closeHistory(tr) : tr.setMeta("addToHistory", false);
          }),
        setReference: (patch) =>
          edit((tr, pos, now) =>
            tr
              .setNodeMarkup(pos, undefined, { ...now.attrs, ...patch })
              .setMeta("addToHistory", false),
          ),
      };
    },
    // The DOM selection of a node selection also reaches the start of what FOLLOWS the node: another island there would
    // pull the focus into its editor (so `Esc`, then `Ctrl+Z`, went astray). Later islands wait, inert, until the
    // selection moves on (one more click enters them).
    chosen({ host }) {
      for (const { element } of registry.list()) {
        if (element === host || element.inert) continue;
        if (host.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) {
          element.inert = true;
          held.push(element);
        }
      }
    },
    left: release,
  });
}

type OwnKeys = "config" | "attrs" | "onEnter" | "reveal" | "setDoc" | "setReference";
