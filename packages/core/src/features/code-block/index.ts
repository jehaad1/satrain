import {
  KernelNodeBuilder,
  mergeAttributes,
  runCommand,
  textblockTypeInputRule,
} from "../../kernel/index.ts";
import { setLines } from "../../placement/set-lines.ts";
import { lineRule } from "../../placement/shortcut.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { codeColorsPlugin, codeView } from "./view.ts";

export { codeColorsChunk } from "./view.ts";

/** Code block attributes. */
export interface CodeBlockAttrs {
  readonly id: string | null;
  readonly language: string | null;
}

const LANG = /^[A-Za-z0-9_+#.-]{1,32}$/;

/** Fenced code blocks: plain text, colored by its language in the editor (the colors are never stored). */
export const codeBlock: FeatureDefinition<"codeBlock"> = /* @__PURE__ */ defineFeature({
  id: "codeBlock",
  group: "structure",
  nodes: ["codeBlock"],
  blockAttrs: { types: ["codeBlock"], keys: ["id"] },
  agent: {
    description: "A code block.",
    attrs: { language: "language id or null" },
    markdown: "```js\nconst a = 1;\n```",
  },
  keymap: {
    toggleCodeBlock: {
      keys: ["Mod-Alt-c"],
      description: "Toggle code block",
      command: "toggleCodeBlock",
    },
  },
  sanitize: {
    nodes: {
      codeBlock: (a) => ({
        ...a,
        language:
          typeof a["language"] === "string" && LANG.test(a["language"]) ? a["language"] : null,
      }),
    },
  },
  extensions: () => [
    KernelNodeBuilder.create({
      name: "codeBlock",
      group: "block",
      content: "text*",
      marks: "",
      code: true,
      defining: true,
      addAttributes() {
        return {
          language: {
            default: null,
            parseHTML: (el: HTMLElement) => {
              const cls = el.firstElementChild?.getAttribute("class") ?? "";
              const m = /language-([^\s]+)/.exec(cls);
              return m?.[1] && LANG.test(m[1]) ? m[1] : null;
            },
            rendered: false,
          },
        };
      },
      parseHTML: () => [{ tag: "pre", preserveWhitespace: "full" }],
      renderHTML: ({ node, HTMLAttributes }) => {
        const lang = node.attrs["language"];
        return [
          "pre",
          mergeAttributes(HTMLAttributes),
          [
            "code",
            typeof lang === "string" && LANG.test(lang) ? { class: `language-${lang}` } : {},
            0,
          ],
        ];
      },
      addNodeView: () => codeView as never,
      addProseMirrorPlugins: () => [codeColorsPlugin()],
      markdownTokenName: "code",
      parseMarkdown: (token, helpers) => {
        const raw = (token.raw ?? "").trimStart(); // up to three spaces may stand before the fence
        if (
          !raw.startsWith("```") &&
          !raw.startsWith("~~~") &&
          token["codeBlockStyle"] !== "indented"
        )
          return [];
        const language =
          typeof token["lang"] === "string" && LANG.test(token["lang"]) ? token["lang"] : null;
        return helpers.createNode(
          "codeBlock",
          { language },
          token.text ? [helpers.createTextNode(token.text)] : [],
        );
      },
      renderMarkdown: (node, h) => {
        const lang = typeof node.attrs?.["language"] === "string" ? node.attrs["language"] : "";
        const body = node.content ? h.renderChildren(node.content) : "";
        // Longer than any fence that the code has itself.
        let longest = 2;
        for (const [waves] of body.matchAll(/~{3,}/g)) longest = Math.max(longest, waves.length);
        const fence = body.includes("```") ? "~".repeat(longest + 1) : "```";
        return `${fence}${LANG.test(lang) ? lang : ""}\n${body}\n${fence}`;
      },
      addCommands() {
        return {
          setCodeBlock: (attrs?: { language?: string | null }) => (props) =>
            setLines(this.name, attrs)(props),
          toggleCodeBlock: (attrs?: { language?: string | null }) => (props) =>
            setLines(this.name, attrs, "paragraph")(props),
        };
      },
      addKeyboardShortcuts() {
        // Where the caret is, when it is in a code block with nothing selected; null otherwise.
        const inCode = () => {
          const { selection } = this.editor.state;
          const { $from, empty } = selection;
          if (!empty || $from.parent.type !== this.type) return null;
          return { $from, atEnd: $from.parentOffset === $from.parent.content.size };
        };
        return {
          "Mod-Alt-c": () => runCommand(this.editor, "toggleCodeBlock"),
          // Enter on a third line that is empty leaves the block (the two empty lines go), as in every editor people know.
          Enter: () => {
            const at = inCode();
            if (!at?.atEnd || !at.$from.parent.textContent.endsWith("\n\n")) return false;
            const pos = at.$from.pos;
            return this.editor
              .chain()
              .command(({ tr }) => {
                tr.delete(pos - 2, pos);
                return true;
              })
              .exitCode()
              .run();
          },
          // Down from the last line of a code block that ends the document opens a line under it to keep writing.
          ArrowDown: () => {
            const at = inCode();
            if (!at?.atEnd) return false;
            const after = at.$from.after();
            if (after < this.editor.state.doc.content.size) return false;
            return this.editor
              .chain()
              .insertContentAt(after, { type: "paragraph" })
              .setTextSelection(after + 1)
              .run();
          },
        };
      },
      addInputRules() {
        return [
          lineRule(
            textblockTypeInputRule({
              find: /^```([A-Za-z0-9_+#.-]*)[\s\n]$/,
              type: this.type,
              getAttributes: (match) => ({ language: match[1] || null }),
            }),
          ),
        ];
      },
    }),
  ],
});
