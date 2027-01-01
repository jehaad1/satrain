import { type FontSources, resolveFonts } from "./resolve.ts";

// module-state-ok: per-document record of the faces already added (WeakMap, keyed and never iterated)
const registered = new WeakMap<Document, Set<string>>();

/**
 * Register the fonts with `document.fonts` (the `FontFace` API: the text stays visible in the fallback while a file
 * loads, so there is no flash of invisible text). Once per document and font; failures leave the fallback in place.
 */
export function registerFontFaces(doc: Document, fonts: FontSources): void {
  const set = doc.fonts;
  const FontFaceCtor = (doc.defaultView as (Window & { FontFace?: typeof FontFace }) | null)
    ?.FontFace;
  if (!set || !FontFaceCtor) return;
  let done = registered.get(doc);
  if (!done) {
    done = new Set();
    registered.set(doc, done);
  }
  for (const f of resolveFonts(fonts)) {
    const key = `${f.name}|${f.src}|${JSON.stringify(f.descriptors)}`;
    if (done.has(key)) continue;
    done.add(key);
    try {
      const face = new FontFaceCtor(f.name, f.src, { display: "swap", ...f.descriptors });
      set.add(face);
      void face.load().catch(() => undefined);
    } catch {
      // an invalid descriptor: keep the fallback stack
    }
  }
}
