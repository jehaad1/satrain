import type { ReactNode } from "react";
import { type Look, LookControl } from "./look-control.tsx";
import "./app.css";

/**
 * The frame every example page shares: a quiet line with its name and the two choices, and below it nothing but the
 * page itself, on the same paper.
 */
export function Page({
  title,
  look,
  languages,
  controls,
  children,
  fill = false,
  parts = false,
}: {
  readonly title: string;
  readonly look: Look;
  readonly languages?: Readonly<Record<string, string>>;
  /** What this page has besides the language and the theme. */
  readonly controls?: ReactNode;
  readonly children: ReactNode;
  /** The page is as tall as the window (a conversation). */
  readonly fill?: boolean;
  /** Several small parts under each other, in the width of the text. */
  readonly parts?: boolean;
}): React.JSX.Element {
  const { locale, theme } = look;
  const dir = locale === "ar" ? "rtl" : "ltr";
  return (
    <div
      className="satrain-root pg-shell"
      dir={dir}
      lang={locale}
      {...(theme === "system" ? {} : { "data-satrain-theme": theme })}
      {...(fill ? { "data-fill": "" } : {})}
    >
      <header className="pg-header">
        <h1>{title}</h1>
        <LookControl look={look} {...(languages ? { languages } : {})}>
          {controls}
        </LookControl>
      </header>
      <main className="pg-main" {...(parts ? { "data-parts": "" } : {})}>
        {children}
      </main>
    </div>
  );
}

/** A count or a log the tests read. Nobody sees it. */
export function Readout({
  label,
  children,
}: {
  readonly label: string;
  readonly children?: ReactNode;
}): React.JSX.Element {
  return (
    <output hidden aria-label={label}>
      {children}
    </output>
  );
}
