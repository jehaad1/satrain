import { later } from "../../internal/later.ts";
import { address, inQuotes } from "../../internal/markdown-text.ts";
import {
  Decoration,
  DecorationSet,
  type EditorView,
  KernelExtensionBuilder,
  KernelMarkBuilder,
  mergeAttributes,
  Plugin,
  runCommand,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { isAllowedUrl, sanitizeUrl } from "../../schema/url-policy.ts";

/** Link options. */
export interface LinkOptions {
  /** Allowed URL schemes (without colon). */
  readonly schemes: readonly string[];
  /** Open external links in a new tab. */
  readonly openInNewTab: boolean;
  /** Turn a typed URL, `www.` host or e-mail address into a link when the next space is typed (default on). */
  readonly autolink: boolean;
  /**
   * Called for a click on a link that would open it: any click when the editor is not editable, Ctrl/Cmd-click or
   * middle click while editing (a plain click in edit mode only places the caret and opens the link popover).
   * Return `true` to handle it yourself (SPA routing); otherwise the link opens in a new tab (edit) or follows the
   * browser default (read-only). Never called for hrefs that fail the scheme allow-list.
   */
  readonly onLinkClick?: (info: LinkClick) => boolean | undefined;
  /**
   * Resolves a relative href (`../page`, `/docs/a`, `?q=1`; never `#block-id` or an absolute URL) when it is clicked,
   * e.g. against the host's router. Return `null` to leave the click alone. The stored href is not changed.
   */
  readonly resolveHref?: (href: string) => string | null;
}
/** What {@link LinkOptions.onLinkClick} receives. */
export interface LinkClick {
  readonly href: string;
  readonly title: string | null;
  /** Whether the editor is editable (edit mode) at the time of the click. */
  readonly editable: boolean;
  /** Ctrl/Cmd was held, or the middle button was used. */
  readonly modifier: boolean;
  readonly event: MouseEvent;
}
/** Link attributes. */
export interface LinkAttrs {
  readonly href: string;
  readonly title: string | null;
}

const DEFAULTS: LinkOptions = {
  schemes: ["http", "https", "mailto", "tel"],
  openInNewTab: true,
  autolink: true,
};

/** Secure links: scheme-allow-listed, `rel` forced, no script URLs ever stored. */
export const link: FeatureDefinition<"link", LinkOptions> = /* @__PURE__ */ defineFeature({
  id: "link",
  group: "mark",
  marks: ["link"],
  keymap: {
    unsetLink: { keys: ["Mod-Shift-k"], description: "Remove link", command: "unsetLink" },
  },
  options: DEFAULTS,
  agent: {
    description: "A hyperlink.",
    markdown: "[words](https://example.com)",
    attrs: { href: "URL (http/https/mailto/tel or relative)", title: "optional" },
  },
  sanitize: {
    marks: {
      link: (a) => {
        const href = sanitizeUrl(a["href"]);
        return href ? { href, title: typeof a["title"] === "string" ? a["title"] : null } : null;
      },
    },
  },
  extensions: (ctx) => {
    const policy = { schemes: ctx.options.schemes };
    return [
      KernelMarkBuilder.create({
        name: "link",
        inclusive: false,
        priority: 1000,
        addAttributes() {
          return {
            href: { default: null },
            title: { default: null },
          };
        },
        parseHTML: () => [
          {
            tag: "a[href]",
            getAttrs: (el) => {
              const node = el as HTMLElement;
              const href = sanitizeUrl(node.getAttribute("href"), policy);
              return href ? { href, title: node.getAttribute("title") || null } : false;
            },
          },
        ],
        renderHTML: ({ HTMLAttributes }) => {
          const href = typeof HTMLAttributes["href"] === "string" ? HTMLAttributes["href"] : "";
          if (!isAllowedUrl(href, policy)) return ["span", mergeAttributes({}, {}), 0];
          const external = /^[a-z][a-z0-9+.-]*:/i.test(href) && !/^(mailto|tel):/i.test(href);
          return [
            "a",
            mergeAttributes(HTMLAttributes, {
              rel: "noopener noreferrer nofollow",
              ...(ctx.options.openInNewTab && external ? { target: "_blank" } : {}),
            }),
            0,
          ];
        },
        markdownTokenName: "link",
        parseMarkdown: (token, helpers) =>
          helpers.applyMark("link", helpers.parseInline(token.tokens ?? []), {
            href: token["href"],
            title: token["title"] || null,
          }),
        renderMarkdown: (node, h) => {
          const href = typeof node.attrs?.["href"] === "string" ? node.attrs["href"] : "";
          const title = typeof node.attrs?.["title"] === "string" ? node.attrs["title"] : "";
          const text = h.renderChildren(node);
          return title
            ? `[${text}](${address(href)} "${inQuotes(title)}")`
            : `[${text}](${address(href)})`;
        },
        addCommands() {
          return {
            setLink:
              (attrs: { href: string; title?: string | null }) =>
              ({ commands, editor }) => {
                const href = sanitizeUrl(attrs.href, policy);
                if (!href) return false;
                // A caret inside an existing link edits the whole link, not a stored mark.
                if (editor.state.selection.empty) commands.extendMarkRange(this.name);
                return commands.setMark(this.name, { href, title: attrs.title ?? null });
              },
            insertLink:
              (attrs: { href: string; text?: string }) =>
              ({ commands }) => {
                const href = sanitizeUrl(attrs.href, policy);
                if (!href) return false;
                return commands.insertContent({
                  type: "text",
                  text: attrs.text ?? href,
                  marks: [{ type: this.name, attrs: { href, title: null } }],
                });
              },
            unsetLink:
              () =>
              ({ commands }) =>
                commands.unsetMark(this.name, { extendEmptyMarkRange: true }),
          };
        },
        addKeyboardShortcuts() {
          return { "Mod-Shift-k": () => runCommand(this.editor, "unsetLink") };
        },
      }),
      KernelExtensionBuilder.create({
        name: "satrainLinkClick",
        addProseMirrorPlugins() {
          // A plain click while editing falls through (caret + popover); everything that "opens" goes through here.
          const open = (view: EditorView, event: MouseEvent): boolean => {
            const a = event.target instanceof Element ? event.target.closest("a[href]") : null;
            const href = a?.getAttribute("href");
            if (!a || !href || !view.dom.contains(a) || !isAllowedUrl(href, policy)) return false;
            const modifier = event.ctrlKey || event.metaKey || event.button === 1;
            if (view.editable && !modifier) return false;
            const block = href.length > 1 && href.startsWith("#") ? href.slice(1) : null;
            const relative = block === null && !/^[a-z][a-z0-9+.-]*:/i.test(href);
            const resolved = relative ? (ctx.options.resolveHref?.(href) ?? href) : href;
            const info: LinkClick = {
              href: resolved,
              title: a.getAttribute("title"),
              editable: view.editable,
              modifier,
              event,
            };
            if (ctx.options.onLinkClick?.(info) === true) {
              event.preventDefault();
              return true;
            }
            if (block !== null) {
              event.preventDefault(); // `#block-id`: scroll + flash inside this document (lazy chunk)
              void import("./internal.ts").then(
                (m) => !view.isDestroyed && m.goToBlock(view, block),
              );
              return true;
            }
            if (!view.editable) return false; // read-only: the anchor's own navigation
            event.preventDefault();
            view.dom.ownerDocument.defaultView?.open(resolved, "_blank", "noopener,noreferrer");
            return true;
          };
          return [
            // Flash of the block a `#block-id` link jumped to: a decoration so ProseMirror owns the attribute.
            new Plugin<{ from: number; to: number } | null>({
              state: {
                init: () => null,
                apply: (tr, v) =>
                  (tr.getMeta("satrain:flash") as { from: number; to: number } | undefined) ??
                  (tr.docChanged ? null : v),
              },
              props: {
                decorations(state) {
                  const v = this.getState(state);
                  return v && v.to > v.from
                    ? DecorationSet.create(state.doc, [
                        Decoration.node(v.from, v.to, { "data-flash": "" }),
                      ])
                    : null;
                },
              },
            }),
            new Plugin({
              props: {
                handleDOMEvents: {
                  click: (view, event) => open(view, event),
                  auxclick: (view, event) => event.button === 1 && open(view, event),
                },
              },
            }),
          ];
        },
      }),
      ...(ctx.options.autolink
        ? [
            KernelExtensionBuilder.create({
              name: "satrainAutolink",
              priority: 950, // above the behaviors keymap (900) so Enter is seen before it splits the block
              addProseMirrorPlugins() {
                // Links the URL-looking word that ends at `from` (EC-LNK-01). The matcher is a lazy chunk, so the check
                // here is a cheap prefilter and the link is added a moment later as its own undo step.
                const schedule = (view: EditorView, from: number): void => {
                  const { parent, parentOffset } = view.state.doc.resolve(from);
                  const word = /\S{4,}$/.exec(
                    parent.textBetween(0, parentOffset, undefined, "\uFFFC"),
                  )?.[0];
                  if (word && /[.:@]/.test(word))
                    later(import("./autolink.ts"), (m) =>
                      m.linkWord(view, from - word.length, word, policy),
                    );
                };
                return [
                  new Plugin({
                    props: {
                      // A space or a plain Enter after the word links it; both still run their normal handling.
                      handleTextInput(view, from, _to, text) {
                        if (text === " " && !view.composing) schedule(view, from);
                        return false;
                      },
                      handleKeyDown(view, event) {
                        const plain = !(
                          event.ctrlKey ||
                          event.metaKey ||
                          event.altKey ||
                          event.shiftKey
                        );
                        if (
                          event.key === "Enter" &&
                          plain &&
                          !view.composing &&
                          view.state.selection.empty
                        )
                          schedule(view, view.state.selection.from);
                        return false;
                      },
                    },
                  }),
                ];
              },
            }),
          ]
        : []),
    ];
  },
});
