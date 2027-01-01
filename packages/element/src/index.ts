import { defineSatrainElement, type SatrainEditorElement as Element } from "./element.ts";

export {
  defineSatrainElement,
  SatrainEditorElement,
  type SatrainElementEventMap,
} from "./element.ts";
export {
  type AppearanceOptions,
  installStyles,
  type MountedEditor,
  type MountOptions,
  type MountUpdate,
  mountEditor,
  type NodeSlot,
  type NodeSlots,
} from "./mount.tsx";
export type { ValueFormat } from "./value.ts";

declare global {
  interface HTMLElementTagNameMap {
    "satrain-editor": Element;
  }
}

defineSatrainElement();
