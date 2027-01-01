import type { ProseNode } from "../../kernel/index.ts";
import { type Frame, type FrameViewProps, frameView } from "../island/frame.ts";
import type { DomNodeView } from "../toggle/node-view.ts";
import { databaseContent } from "./content.ts";
import type { DatabaseHost, DatabaseRefAttrs, DatabaseRegistry } from "./registry.ts";

const FOCUSABLE = "[tabindex], button, input, select, textarea, a[href]";

const attrsOf = (node: ProseNode): DatabaseRefAttrs => ({
  id: typeof node.attrs["id"] === "string" ? node.attrs["id"] : null,
  databaseId: typeof node.attrs["databaseId"] === "string" ? node.attrs["databaseId"] : null,
  viewId: typeof node.attrs["viewId"] === "string" ? node.attrs["viewId"] : null,
  data: databaseContent(node.attrs["data"]),
  height: typeof node.attrs["height"] === "number" ? node.attrs["height"] : null,
  showTitle: typeof node.attrs["showTitle"] === "boolean" ? node.attrs["showTitle"] : null,
});

/**
 * Editing view of a database block: the shared frame (`../island/frame.ts`) around the
 * views the UI layer mounts (`<DatabaseBlocks>`). Until then its name keeps the block visible.
 */
export function databaseView(
  props: FrameViewProps,
  registry: DatabaseRegistry,
  label: () => string,
): DomNodeView {
  return frameView<DatabaseHost, Pick<DatabaseHost, "attrs" | "onEnter" | "setAttrs" | "remove">>(
    props,
    registry,
    {
      name: "satrain-database",
      holder: "placeholder",
      sync({ dom, node }, placeholder) {
        const a = attrsOf(node());
        dom.setAttribute("aria-label", label());
        placeholder.textContent = label();
        if (a.databaseId) dom.dataset["databaseId"] = a.databaseId;
        else delete dom.dataset["databaseId"];
        if (a.viewId) dom.dataset["viewId"] = a.viewId;
        else delete dom.dataset["viewId"];
        if (a.height) dom.style.setProperty("--satrain-database-height", `${a.height}px`);
        else dom.style.removeProperty("--satrain-database-height");
      },
      own(frame) {
        reachable(frame);
        return {
          attrs: () => attrsOf(frame.node()),
          onEnter: null,
          setAttrs: (patch) =>
            frame.edit((tr, pos, now) => {
              for (const [name, value] of Object.entries(patch))
                if (now.attrs[name] !== value) tr.setNodeAttribute(pos, name, value);
              return tr.setMeta("addToHistory", false);
            }),
          remove() {
            if (!props.editor.isEditable) return;
            frame.edit((tr, pos, now) => tr.delete(pos, pos + now.nodeSize));
            props.editor.view.focus();
          },
        };
      },
      chosen({ dom, host, selected }) {
        delete dom.dataset["entered"];
        // A pointer that rests on it may never move before it presses again.
        dom.ownerDocument.defaultView?.requestAnimationFrame(() => {
          if (selected() && dom.matches(":hover")) host.inert = false;
        });
      },
    },
  );
}

/** A selected block is inert for the keyboard only: a pointer may press anything in it at once. */
function reachable({ dom, host, selected }: Frame): void {
  // Who has gone in is not looking at a selected block, also while a menu of the block has the focus.
  host.addEventListener("focusin", () => {
    dom.dataset["entered"] = "";
  });
  const reach = (): void => {
    if (selected()) host.inert = false;
  };
  dom.addEventListener("pointermove", reach);
  dom.addEventListener("pointerdown", reach);
  dom.addEventListener("pointerleave", () => {
    if (selected() && !host.matches(":focus-within")) host.inert = true;
  });
  // The browser does not move the focus to what is pressed inside a selected range (it could be dragged): we do.
  host.addEventListener("mousedown", (e) => {
    if (!selected() || e.defaultPrevented) return;
    const at = (e.target as Element).closest<HTMLElement>(FOCUSABLE); // as-ok: DOM event target
    if (at && at !== host && host.contains(at)) at.focus({ preventScroll: true });
  });
}
