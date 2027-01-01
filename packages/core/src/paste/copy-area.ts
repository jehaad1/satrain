/** Copy text where the page has no `navigator.clipboard`: from a field nobody sees. `false` when the browser refuses. */
export function copyFromArea(doc: Document, text: string): boolean {
  const area = doc.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.insetBlockStart = "0";
  area.style.opacity = "0";
  doc.body.appendChild(area);
  area.select();
  try {
    return doc.execCommand("copy");
  } finally {
    area.remove();
  }
}
