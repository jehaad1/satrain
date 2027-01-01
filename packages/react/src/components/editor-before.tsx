import type { JSONObject } from "@satrain/core";
import type { EditorProps } from "./editor.tsx";
import { StaticBody } from "./static-body.tsx";

const EMPTY = { type: "doc", content: [{ type: "paragraph" }] } as const;

/**
 * The document where its editor will be, readable at once. Only a server draws it: `imports` in this package's
 * `package.json` gives a page `editor-before.browser.tsx` instead, so nobody downloads the code for it.
 */
export function EditorBefore(props: EditorProps): React.JSX.Element {
  const { content, ssr, shadow, className, theme, dir, preset = "blocks" } = props;
  const readable = ssr !== "none" && !shadow && isDocument(content);
  return (
    <StaticBody
      content={readable ? content : EMPTY}
      preset={preset}
      {...(props.catalogue ? { catalogue: props.catalogue } : {})}
      {...(props.numerals ? { numerals: props.numerals } : {})}
      {...(theme ? { theme } : {})}
      {...(dir === "ltr" || dir === "rtl" ? { dir } : {})}
      {...(className ? { className } : {})}
    />
  );
}

const isDocument = (content: EditorProps["content"]): content is JSONObject =>
  typeof content === "object" && content !== null && !Array.isArray(content);
