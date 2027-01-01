import type { Editor } from "@tiptap/core";
import type { ProseNode } from "./pm.ts";

type Views = Editor["extensionManager"]["nodeViews"];

function mark(view: { readonly dom: unknown }, node: ProseNode): void {
  const id: unknown = node.attrs["id"];
  if (typeof id === "string") (view.dom as Partial<HTMLElement>).setAttribute?.("data-id", id); // as-ok: every member is optional
}

/**
 * A block with a view of its own (a toggle, a formula, an embed, a host's block) carries its id on its element like
 * every other block: menus, drags, motion and links find blocks on the page by it.
 */
export function carryIds(editor: Editor): void {
  const manager = editor.extensionManager;
  const proto: unknown = Object.getPrototypeOf(manager);
  Object.defineProperty(manager, "nodeViews", {
    get(): Views {
      const views = { ...(Reflect.get(proto as object, "nodeViews", manager) as Views) }; // as-ok: the getter we stand in for
      for (const [name, create] of Object.entries(views))
        views[name] = (...args) => {
          const view = create(...args);
          mark(view, args[0]);
          const update = view.update?.bind(view);
          if (update)
            view.update = (node, ...rest) => {
              const kept = update(node, ...rest);
              if (kept) mark(view, node);
              return kept;
            };
          return view;
        };
      return views;
    },
  });
}
