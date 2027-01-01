import { type ReactNode, useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEarlyEffect } from "../hooks/use-early-effect.ts";

/** Props of {@link ShadowRoot}. */
export interface ShadowRootProps {
  /**
   * Stylesheets for the shadow tree: CSS text (the Satrain stylesheet imported as text with your bundler, e.g. Vite `?inline`) or constructed
   * sheets. Document styles do not cross the boundary. `@font-face` must stay in the document.
   */
  readonly styles: readonly (string | CSSStyleSheet)[];
  readonly children?: ReactNode;
}

const supportsAdopted = (doc: Document): boolean =>
  "adoptedStyleSheets" in doc &&
  typeof CSSStyleSheet !== "undefined" &&
  "replaceSync" in CSSStyleSheet.prototype;

/**
 * Render children inside an open shadow root: the host app's CSS cannot reach the editor and the
 * editor's cannot leak out. Stylesheets are adopted (`adoptedStyleSheets`, shared by every instance); browsers without
 * it get `<style>` elements. Overlays (menus, popovers, the docked toolbar) mount inside the same shadow tree.
 *
 * @example
 * <ShadowRoot styles={[satrainCss]}><Editor preset="blocks" /></ShadowRoot>
 * @since 0.1.0
 */
export function ShadowRoot({ styles, children }: ShadowRootProps): React.JSX.Element {
  // The container exists from the first render, so children mount in the SAME commit (their passive effects see it
  // attached): the editor must not wait a render for its mount point, or StrictMode's deferred destroy can win.
  const [container] = useState<HTMLDivElement | null>(() => {
    if (typeof document === "undefined") return null;
    const box = document.createElement("div");
    box.setAttribute("data-satrain-shadow-container", "");
    return box;
  });
  const hostRef = useRef<HTMLDivElement | null>(null);
  const attach = useCallback(
    (host: HTMLDivElement | null): void => {
      hostRef.current = host;
      if (!host || !container) return;
      const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
      if (container.parentNode !== shadow) shadow.append(container);
    },
    [container],
  );

  useEarlyEffect(() => {
    const host = hostRef.current;
    const shadow = host?.shadowRoot;
    if (!host || !shadow) return;
    const doc = host.ownerDocument;
    const elements: HTMLStyleElement[] = [];
    if (supportsAdopted(doc)) {
      shadow.adoptedStyleSheets = styles.map((style) => {
        if (typeof style !== "string") return style;
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(style);
        return sheet;
      });
    } else {
      for (const style of styles) {
        const el = doc.createElement("style");
        el.textContent =
          typeof style === "string"
            ? style
            : [...style.cssRules].map((rule) => rule.cssText).join("\n");
        shadow.prepend(el);
        elements.push(el);
      }
    }
    return () => {
      for (const el of elements) el.remove();
      if (supportsAdopted(doc)) shadow.adoptedStyleSheets = [];
    };
  }, [styles]);

  return (
    <div ref={attach} data-satrain-shadow-host="" style={{ display: "contents" }}>
      {container ? createPortal(children, container) : null}
    </div>
  );
}
