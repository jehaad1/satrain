import type { HostSet } from "../../internal/host-set.ts";
import {
  type EditorView,
  NodeSelection,
  type ProseNode,
  Selection,
  type Transaction,
} from "../../kernel/index.ts";
import { type DomNodeView, ownerDocument, type ToggleViewProps } from "../toggle/node-view.ts";

/** What the view of a framed block needs from the engine's node-view props. */
export interface FrameViewProps {
  readonly node: ProseNode;
  readonly editor: ToggleViewProps["editor"] & {
    readonly view: EditorView;
    readonly isEditable: boolean;
  };
  getPos(): number | undefined;
}

/** The part of a host that is the same for every framed block. */
interface FrameHandle {
  readonly id: string;
  readonly element: HTMLElement;
  readonly editable: boolean;
  readonly selected: boolean;
  select(): void;
  focusParent(where: "before" | "after"): void;
}

/** A framed block being built: its elements, its node as it is now, and a way to change it. */
export interface Frame {
  readonly dom: HTMLElement;
  readonly host: HTMLElement;
  node(): ProseNode;
  selected(): boolean;
  /** Dispatch what `change` makes of the node at its place in the document. */
  edit(change: (tr: Transaction, pos: number, node: ProseNode) => Transaction): void;
}

/** What one kind of framed block adds. */
interface FrameKind<Own> {
  /** Class name; the host inside is `<name>__host`, what stands in it until the UI mounts `<name>__<holder>`. */
  readonly name: string;
  readonly holder: string;
  /** Show the node's attributes on the elements. */
  sync(frame: Frame, holder: HTMLElement): void;
  own(frame: Frame): Own;
  /** After the block was selected as a node, and after it no longer is. */
  chosen?(frame: Frame): void;
  left?(frame: Frame): void;
}

/** What is written in. */
const TEXT = '[contenteditable="true"], input, textarea';

/**
 * The editing view of a block that holds an editor or a database of its own: a
 * frame (`role=group`) with a `contenteditable=false` host the UI layer fills. Events and DOM changes inside the host
 * belong to what lives there (`stopEvent`, `ignoreMutation`).
 */
export function frameView<
  H extends FrameHandle & Own,
  Own extends { onEnter: ((where: "start" | "end") => void) | null },
>(props: FrameViewProps, hosts: HostSet<H>, kind: FrameKind<Own>): DomNodeView {
  const doc = ownerDocument(props.editor);
  const dom = doc.createElement("section");
  dom.className = kind.name;
  dom.setAttribute("role", "group");
  const host = doc.createElement("div");
  host.className = `${kind.name}__host`;
  host.contentEditable = "false";
  const holder = doc.createElement("div");
  holder.className = `${kind.name}__${kind.holder}`;
  host.append(holder);
  dom.append(host);
  let node = props.node;
  let selected = false;

  /** Do something at the place of the block; without a place (it is gone) nothing. */
  const at = (act: (view: EditorView, pos: number, now: ProseNode) => void): void => {
    const pos = props.getPos();
    const { view } = props.editor;
    const now = typeof pos === "number" ? view.state.doc.nodeAt(pos) : null;
    if (typeof pos === "number" && now) act(view, pos, now);
  };
  const frame: Frame = {
    dom,
    host,
    node: () => node,
    selected: () => selected,
    edit: (change) =>
      at((view, pos, now) => {
        const tr = change(view.state.tr, pos, now);
        if (tr.docChanged) view.dispatch(tr);
      }),
  };
  /** Select, then focus at once: a deferred focus loses the next keystroke. */
  const go = (where: (d: ProseNode, pos: number, now: ProseNode) => Selection): void =>
    at((view, pos, now) => {
      view.dispatch(view.state.tr.setSelection(where(view.state.doc, pos, now)));
      view.focus();
    });
  const base: FrameHandle = {
    get id() {
      const id: unknown = node.attrs["id"];
      return typeof id === "string" ? id : "";
    },
    element: host,
    get editable() {
      return props.editor.isEditable;
    },
    get selected() {
      return selected;
    },
    select() {
      delete dom.dataset["entered"];
      go((d, pos) => NodeSelection.create(d, pos));
    },
    focusParent(where) {
      const before = where === "before";
      go((d, pos, now) =>
        Selection.near(d.resolve(before ? pos : pos + now.nodeSize), before ? -1 : 1),
      );
    },
  };
  const handle = Object.assign(base, kind.own(frame)) as H; // as-ok: H is exactly these two
  const sync = (): void => kind.sync(frame, holder);
  sync();
  // Enter on a selected block, or a click on its frame, goes into it.
  dom.addEventListener("mousedown", (e) => {
    if (!selected || !handle.editable || !handle.onEnter) return;
    if (e.target !== dom && e.target !== host) return;
    e.preventDefault();
    host.inert = false;
    handle.onEnter("start");
  });
  // Firefox puts no caret and selects no word with the mouse in anything that can be dragged. So a press in a text of the
  // block is for that text, and one beside it can drag the block.
  if (node.type.spec.draggable)
    dom.addEventListener(
      "pointerdown",
      ({ target }) => {
        const text = target instanceof Element ? target.closest(TEXT) : null;
        dom.draggable = !host.contains(text);
      },
      true,
    );
  let off = (): void => undefined;
  // The view does not exist yet while node views are constructed: register on the next microtask.
  queueMicrotask(() => {
    off = hosts.register(handle);
  });
  return {
    dom,
    update(next) {
      if (next.type !== node.type) return false;
      node = next;
      sync();
      hosts.touch();
      return true;
    },
    stopEvent: (event) => host.contains(event.target as Node | null),
    ignoreMutation: (m) => host.contains(m.target) || m.target === dom,
    // While the block is selected as a node its content is inert: otherwise the browser follows the DOM selection
    // (which spans the node) into it and steals the focus from the page (found by e2e).
    selectNode() {
      selected = true;
      dom.dataset["selected"] = "";
      host.inert = true;
      kind.chosen?.(frame);
    },
    deselectNode() {
      selected = false;
      delete dom.dataset["selected"];
      host.inert = false;
      kind.left?.(frame);
    },
    destroy() {
      off();
    },
  } as DomNodeView & { selectNode(): void; deselectNode(): void; destroy(): void };
}
