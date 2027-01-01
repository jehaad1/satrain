import { withoutMarkers } from "./framing.ts";

/** What a model says before the answer although nobody asked: "Sure!" on a line of its own. */
const GREETING =
  /^(?:sure|certainly|of course|absolutely|بالتأكيد|بالطبع|أكيد|حسن[اً]+)(?:[,،!.:][^\n]{0,120})?[ \t]*\n+(?=\S)/i;
/** "Here is the rewritten text:" on a line of its own, with a word for what an answer is (not "Here are three reasons:"). */
const ANNOUNCED =
  /^(?:here(?:'s|’s| is| are)|below is|إليك|تفضل|هذه هي|هذا هو)\s[^\n]{0,80}?(?:version|text|rewrit|translat|summary|outline|revis|improve|correct|shorten|expand|continuation|نص|نسخة|ترجمة|ملخص|صياغة)[^\n]{0,60}[:：][ \t]*\n+(?=\S)/i;
/** The whole answer in a fence, as if Markdown were code. */
const WRAPPED =
  /^(`{3,}|~{3,})[ \t]*(markdown|md|text|plaintext)?[ \t]*\n([\s\S]*?)(?:\n?\1[ \t]*)?$/i;
const QUOTES: readonly (readonly [string, string])[] = [
  ['"', '"'],
  ["“", "”"],
  ["«", "»"],
]; // module-state-ok: immutable pairs

/** Tags that people and models write in Markdown, in the words of the editor. Never inside code. */
const plainTags = (text: string): string =>
  text
    .split(/(^(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^(?:`{3,}|~{3,})[ \t]*$|$(?![\s\S]))|`[^`\n]*`)/m)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part
            .replace(
              /<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>\s*/gi,
              (_, summary: string) =>
                `:::toggle\n\n::summary ${summary.replace(/\s+/g, " ").trim()}\n\n`,
            )
            .replace(/\s*<\/details>/gi, "\n\n:::")
            .replace(/<br\s*\/?>[ \t]*\n?/gi, "\\\n")
            .replace(/<(b|strong)>([\s\S]*?)<\/\1>/gi, "**$2**")
            .replace(/<(i|em)>([\s\S]*?)<\/\1>/gi, "*$2*")
            .replace(/<\/?(?:u|mark|span|font|center|p|div|small)(?:\s[^<>]*)?>/gi, ""),
    )
    .join("");

/**
 * Models are asked for the text and nothing else, and still add things: a fence around it, a greeting, quotation
 * marks, the markers of the document, HTML. Take those off, and nothing of the text. `done` is false while the answer
 * is still coming: then its unfinished end is left out.
 */
export function cleanAnswer(
  raw: string,
  { done, original, code = false }: { done: boolean; original: string; code?: boolean },
): string {
  let text = raw
    .replace(/\r\n?/g, "\n")
    .replace(/^\s*<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/i, "")
    .replace(/^\s*\n/, "");
  if (!done) text = text.replace(/⟦[^⟦⟧]*$|<[^<>\n]*$/, "");
  if (code) {
    const inner = /^\s*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)(?:\n?\1\s*)?$/.exec(text)?.[2];
    return inner ?? text;
  }
  text = withoutMarkers(text).replace(
    /^\s*<(document|selection)>\s*|\s*<\/(?:document|selection)>\s*$/gi,
    "",
  );
  for (const words of [GREETING, ANNOUNCED])
    if (!words.test(original)) text = text.replace(words, "");
  const fence = WRAPPED.exec(text.trimEnd());
  // A fence without a name could be real code: it goes only when it holds more than that one block of code.
  if (
    fence &&
    (fence[2] || /^(?:#{1,6} |[-*] |\d+\. |> )/m.test(fence[3] ?? "")) &&
    !/^\s*(`{3}|~{3})/.test(original)
  )
    text = fence[3] ?? "";
  if (done) {
    const line = text.trim();
    for (const [open, close] of QUOTES)
      if (
        line.length > 2 &&
        line.startsWith(open) &&
        line.endsWith(close) &&
        !original.trim().startsWith(open) &&
        !line.slice(1, -1).includes(open) &&
        !line.slice(1, -1).includes(close)
      )
        text = line.slice(1, -1);
  }
  return plainTags(text);
}
