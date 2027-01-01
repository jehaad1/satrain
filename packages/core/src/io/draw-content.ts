/**
 * Finish exported HTML in the page: equations are drawn, code gets its colors and a sound the editor's own player, named
 * in the language of the page (`lang`). `<Content>` does this by itself in the browser; call it for HTML a server made.
 * The code loads only when there is something to draw, and a second call does nothing to what is drawn already.
 *
 * @example
 * await drawContent(document.querySelector("article"));
 * @since 0.1.0
 */
export async function drawContent(root: ParentNode): Promise<void> {
  if (root.querySelector(".satrain-math, pre > code, .satrain-audio"))
    await (await import("./draw-late.ts")).drawAll(root);
}
