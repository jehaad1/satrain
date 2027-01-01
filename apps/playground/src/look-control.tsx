import {
  EditorProvider,
  Icon,
  IconButton,
  type IconName,
  Menu,
  type MenuEntry,
  type ThemeName,
  useCreateEditor,
} from "@satrain/react";
import { type ReactNode, useRef, useState } from "react";
import { LOCALE, remember, THEME } from "./address.ts";

/** What the address asked for, changed in place: the language and the colors of a demo page. */
export interface Look {
  readonly locale: string;
  readonly theme: ThemeName;
  readonly setLocale: (locale: string) => void;
  readonly setTheme: (theme: ThemeName) => void;
}

/** Somebody has written something here, or `?keep` asks for it: another language must not take the words away. */
// module-state-ok: a page of its own, and gone with it
let touched = new URLSearchParams(location.search).has("keep");
window.addEventListener("beforeinput", () => (touched = true), { capture: true });

/**
 * The look of a page, kept in its address. Another language brings the page in that language, unless there are words of
 * the person on it: then only the language of the editor changes, in place.
 */
export function useLook(first: ThemeName = "system"): Look {
  const [locale, setLocale] = useState(LOCALE);
  const [theme, setTheme] = useState<ThemeName>(THEME ?? first);
  return {
    locale,
    theme,
    setLocale: (next) => {
      remember("locale", next);
      if (touched) setLocale(next);
      else location.reload();
    },
    setTheme: (next) => {
      setTheme(next);
      remember("theme", String(next));
    },
  };
}

/** One of several, behind a small button. */
export function Pick({
  label,
  icon,
  words,
  value,
  choices,
  onPick,
}: {
  readonly label: string;
  readonly icon?: IconName;
  /** Shown instead of an icon. */
  readonly words?: string;
  /** The one that is on. Without it these are things to do. */
  readonly value?: string;
  readonly choices: Readonly<Record<string, string>>;
  readonly onPick: (id: string) => void;
}): React.JSX.Element {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const items: MenuEntry[] = Object.entries(choices).map(([id, name]) => ({
    id,
    label: name,
    ...(value === undefined ? {} : { checked: id === value }),
  }));
  return (
    <>
      <IconButton
        ref={button}
        label={label}
        {...(words
          ? {
              "data-icon-only": undefined,
              "data-menu": "",
              glyph: (
                <>
                  {words}
                  <Icon name="chevron-down" />
                </>
              ),
            }
          : { icon })}
        aria-haspopup="menu"
        aria-expanded={open}
        {...(value === undefined ? {} : { value })}
        onClick={() => setOpen(!open)}
      />
      <Menu
        open={open}
        anchor={button.current}
        items={items}
        label={label}
        placement="bottom-end"
        {...(value === undefined ? { itemRole: "menuitem" as const } : {})}
        onSelect={(id) => {
          setOpen(false);
          onPick(id);
          button.current?.focus();
        }}
        onDismiss={() => setOpen(false)}
      />
    </>
  );
}

const LANGUAGES = { en: "English", ar: "العربية" };

/** The language and the theme of a demo page: the same two buttons on every one of them, with the editor's own menus. */
export function LookControl({
  look,
  languages = LANGUAGES,
  children,
}: {
  readonly look: Look;
  readonly languages?: Readonly<Record<string, string>>;
  /** More of the same kind, before them. */
  readonly children?: ReactNode;
}): React.JSX.Element {
  const ar = look.locale === "ar";
  // Menus belong to an editor; this one is never shown, it lends them its language and its colors.
  const editor = useCreateEditor({ preset: "inline", locale: ar ? "ar" : "en" }, []);
  return (
    <EditorProvider editor={editor} theme={look.theme} className="pg-controls">
      {children}
      <Pick
        label={ar ? "اللغة" : "Language"}
        icon="globe"
        value={look.locale}
        choices={languages}
        onPick={look.setLocale}
      />
      <Pick
        label={ar ? "المظهر" : "Theme"}
        icon={look.theme === "dark" ? "moon" : "sun"}
        value={String(look.theme)}
        choices={
          ar
            ? { light: "فاتح", dark: "داكن", system: "حسب الجهاز" }
            : { light: "Light", dark: "Dark", system: "Same as the device" }
        }
        onPick={(id) => look.setTheme(id as ThemeName)} // as-ok: the ids above
      />
    </EditorProvider>
  );
}
