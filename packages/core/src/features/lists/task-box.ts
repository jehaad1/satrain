import { KernelExtensionBuilder, Plugin } from "../../kernel/index.ts";

/**
 * The box of a task (EC-LST-13). It records the tick itself, before the node view that TipTap brings: that one always puts
 * the focus into the text, which on a phone opens the keyboard and jumps to wherever the caret was last. Here only a mouse
 * takes the focus to the text (so that undo works at once); a finger ticks and nothing else happens, and a person on a
 * keyboard stays on the box.
 *
 * A box shows what the document says. When the editor refuses the change (a locked block, a mode, a filter) the box is put
 * back.
 */
export const taskBox = (): ReturnType<typeof KernelExtensionBuilder.create> =>
  KernelExtensionBuilder.create({
    name: "satrainTaskBox",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          view(view) {
            let pointer = "";
            const onPress = (event: Event): void => {
              pointer = "pointerType" in event ? String(event.pointerType) : ""; // a key has none
            };
            const onChange = (event: Event): void => {
              const box = event.target;
              if (!(box instanceof HTMLInputElement) || box.type !== "checkbox") return;
              const item = box.closest("li[data-checked]");
              const content = item?.querySelector(":scope > div");
              if (!item || !content || !view.dom.contains(item)) return;
              event.stopPropagation();
              if (view.editable) {
                const $in = view.state.doc.resolve(view.posAtDOM(content, 0));
                for (let depth = $in.depth; depth > 0; depth--) {
                  if ($in.node(depth).type.name !== "taskItem") continue;
                  if (pointer === "mouse" && !view.hasFocus()) view.focus();
                  view.dispatch(
                    view.state.tr.setNodeAttribute($in.before(depth), "checked", box.checked),
                  );
                  break;
                }
              }
              const recorded = item.getAttribute("data-checked") === "true";
              if (box.checked !== recorded) box.checked = recorded;
            };
            const events = { pointerdown: onPress, keydown: onPress, change: onChange };
            const each = Object.entries(events);
            for (const [name, on] of each) view.dom.addEventListener(name, on, true);
            return {
              destroy() {
                for (const [name, on] of each) view.dom.removeEventListener(name, on, true);
              },
            };
          },
        }),
      ];
    },
  });
