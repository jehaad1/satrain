import { codeColorsChunk } from "../features/code-block/view.ts";
import { texChunk } from "../features/math/chunk.ts";
import { enBlocks } from "../i18n/locales/en-blocks.ts";

/** Whole equations; one on a line of its own stands in the box that scrolls, as in the editor. */
async function equations(all: readonly HTMLElement[]): Promise<void> {
  if (all.length === 0) return;
  const { renderTex } = await texChunk.load();
  for (const el of all) {
    const display = el.tagName === "DIV";
    const out = display ? el.ownerDocument.createElement("div") : el;
    const drawn = renderTex(el.dataset["latex"] ?? "", display, out);
    el.toggleAttribute("data-waiting", false); // without a formula its source takes the room it needs
    if (!drawn) continue;
    if (display) {
      out.className = "satrain-math__out";
      el.replaceChildren(out);
    }
    el.toggleAttribute("data-drawn", true);
  }
}

async function colors(all: readonly HTMLElement[]): Promise<void> {
  if (all.length === 0) return;
  const { paintCode } = await codeColorsChunk.load();
  for (const el of all) {
    paintCode(el, /(?:^|\s)language-(\S+)/.exec(el.className)?.[1] ?? null);
    el.toggleAttribute("data-drawn", true);
  }
}

/** The editor's own player, named in the language of the page. */
async function players(all: readonly HTMLElement[]): Promise<void> {
  if (all.length === 0) return;
  const { enhanceAudio } = await import("../features/media/audio-player.ts");
  for (const frame of all) {
    const arabic = frame.closest("[lang]")?.getAttribute("lang")?.startsWith("ar");
    const words = arabic ? (await import("../i18n/locales/ar-blocks.ts")).arBlocks : enBlocks;
    enhanceAudio(frame, {
      play: words["media.play"],
      pause: words["media.pause"],
      seek: words["media.seek"],
    });
  }
}

/** The work of `drawContent`, fetched when a page has something to draw. */
export async function drawAll(root: ParentNode): Promise<void> {
  const all = (what: string): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(what)];
  await Promise.all([
    equations(all(".satrain-math:not([data-drawn])")),
    colors(all("pre > code:not([data-drawn])")),
    players(all(".satrain-audio")),
  ]);
}
