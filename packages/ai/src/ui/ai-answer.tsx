import type { JSONObject, SatrainEditor } from "@satrain/core";
import { Content } from "@satrain/react";
import { memo, useLayoutEffect, useRef } from "react";
import { type Arrivals, noArrivals, showArriving } from "./arriving.ts";

/** One block of the answer. Those that are finished are not drawn again; in the last one new words fade in. */
const AnswerBlock = memo(function AnswerBlock({
  block,
  lang,
  live,
}: {
  readonly block: JSONObject;
  readonly lang: string;
  readonly live: boolean;
}): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef<Arrivals>(noArrivals());
  // biome-ignore lint/correctness/useExhaustiveDependencies: each time the block is drawn
  useLayoutEffect(() => {
    if (live && box.current) showArriving(box.current, seen.current, performance.now());
  }, [block, live]);
  return (
    <div ref={box} className="satrain-ai-block">
      <Content content={{ type: "doc", content: [block] }} preset="blocks" lang={lang} />
    </div>
  );
});

/**
 * The answer as it will look in the page, block by block. While it is written the newest words fade in and the end stays
 * in sight, unless the reader has scrolled back to read.
 */
export function AIAnswer({
  editor,
  blocks,
  live,
}: {
  readonly editor: SatrainEditor;
  readonly blocks: readonly JSONObject[];
  readonly live: boolean;
}): React.JSX.Element {
  const end = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each time there is more of it
  useLayoutEffect(() => {
    const box = end.current?.parentElement;
    if (!live || !box) return;
    const away = box.scrollHeight - box.scrollTop - box.clientHeight; // geometry-ok: how far the answer is scrolled
    if (away < 72) box.scrollTop = box.scrollHeight; // geometry-ok: its own end
  }, [blocks, live]);
  return (
    <div ref={end} className="satrain-ai-answer">
      {blocks.map((block, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: an answer only grows at its end
        <AnswerBlock key={i} block={block} lang={editor.locale} live={live} />
      ))}
    </div>
  );
}
