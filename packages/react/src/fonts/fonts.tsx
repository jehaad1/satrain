import { createContext, useContext, useEffect, useMemo } from "react";
import { type FontSources, fontCss } from "./resolve.ts";

export type { FontSource, FontSources } from "./resolve.ts";

/** The fonts of the nearest `<Editor fonts>`; the family menu lists them. */
export const FontsContext: React.Context<FontSources | null> = createContext<FontSources | null>(
  null,
);

/** The fonts provided by the editor above (`null` outside one). */
export function useFonts(): FontSources | null {
  return useContext(FontsContext);
}

/** Renders the `<style>` for the font ids and registers the faces. */
export function FontSourcesStyle({ fonts }: { readonly fonts: FontSources }): React.JSX.Element {
  const css = useMemo(() => fontCss(fonts), [fonts]);
  useEffect(() => {
    // Without the files the fallback of each family stays, as when a file cannot be fetched.
    void import("./faces.ts").then(
      (m) => m.registerFontFaces(document, fonts),
      () => undefined,
    );
  }, [fonts]);
  return <style data-satrain-fonts="">{css}</style>;
}
