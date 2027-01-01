/** Elements that start a line of their own. */
// module-state-ok: immutable selector
const BLOCKS =
  "address,article,aside,blockquote,dd,div,dt,figcaption,footer,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,p,pre,section,table,tr,ul,ol";

/**
 * The words of an HTML clipboard, a line per block and a tab between cells, for the paste that cannot have its pipeline
 * (EC-PST-23). The page is parsed in a document of its own: nothing in it runs or loads.
 */
export function plainFromHtml(html: string, win: Window & typeof globalThis): string {
  const { body } = new win.DOMParser().parseFromString(html, "text/html");
  for (const el of body.querySelectorAll("script,style,template,noscript,title")) el.remove();
  for (const el of body.querySelectorAll("td,th")) el.append("\t");
  // A line break of the source is a space, one of the page is a line.
  const lines = body.ownerDocument.createTreeWalker(body, 4); // SHOW_TEXT
  for (let node = lines.nextNode(); node; node = lines.nextNode())
    if (!node.parentElement?.closest("pre"))
      node.nodeValue = node.nodeValue?.replace(/[ \n\r\f]+/g, " ") ?? "";
  for (const el of body.querySelectorAll("br")) el.replaceWith("\n");
  for (const el of body.querySelectorAll(BLOCKS)) {
    el.before("\n");
    el.after("\n");
  }
  return (body.textContent ?? "").replace(/[ \t]*\n[ \n]*/g, "\n").trim();
}
