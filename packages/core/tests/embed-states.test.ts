// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  displayAddress,
  EMBED_TIMEOUT_MS,
  embedMarkKind,
  siteName,
} from "../src/features/embed/view.ts";
import { build, createEditor, type SatrainEditor } from "../src/index.ts";

const URL_YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const open: SatrainEditor[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mk(locale?: "ar") {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({
    preset: "blocks",
    ...(locale ? { locale } : {}),
    content: build.doc(build.node("embed", { url: URL_YT }), build.p()),
  });
  e.mount(el);
  open.push(e);
  const figure = (): HTMLElement =>
    el.querySelector<HTMLElement>("figure.satrain-embed") as HTMLElement;
  const iframe = (): HTMLIFrameElement => figure().querySelector("iframe") as HTMLIFrameElement;
  const status = (): string => figure().querySelector(".satrain-embed__status")?.textContent ?? "";
  const retry = (): HTMLButtonElement =>
    figure().querySelector(".satrain-media__retry") as HTMLButtonElement;
  return { e, el, figure, iframe, status, retry };
}

describe("EC-EMB-14 an embed that has not loaded shows a real state, never a blank or white frame", () => {
  it("names the site and the address the way a note reads them", () => {
    expect(siteName("youtube", URL_YT)).toBe("YouTube");
    expect(siteName(null, "https://www.example.org/a")).toBe("example.org");
    expect(displayAddress(URL_YT)).toBe("youtube.com/watch?v=dQw4w9WgXcQ");
    expect(displayAddress("https://figma.com/file/x/")).toBe("figma.com/file/x");
  });

  it("draws a quiet mark of what the frame holds (a film, a sound, a page), never the provider's logo", () => {
    expect(embedMarkKind("vimeo")).toBe("video");
    expect(embedMarkKind("spotify")).toBe("audio");
    expect(embedMarkKind("google-maps")).toBe("page");
    expect(embedMarkKind(null)).toBe("page");
    const { figure } = mk();
    const mark = figure().querySelector(".satrain-embed__cover > svg.satrain-embed__mark");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    // The mark comes first, then the words, the line and the actions: one centered composition.
    expect(
      [...(figure().querySelector(".satrain-embed__cover")?.children ?? [])].map(
        (c) => c.classList[0],
      ),
    ).toEqual([
      "satrain-embed__mark",
      "satrain-embed__text",
      "satrain-embed__status",
      "satrain-embed__actions",
    ]);
  });

  it("stands in with the site's card while loading, then shows the frame once it has loaded", () => {
    const { figure, iframe, status } = mk();
    expect(figure().dataset["embedState"]).toBe("loading");
    expect(figure().querySelector(".satrain-embed__site")?.textContent).toBe("YouTube");
    expect(figure().querySelector(".satrain-embed__address")?.textContent).toBe(
      "youtube.com/watch?v=dQw4w9WgXcQ",
    );
    expect(status()).toBe("Loading");
    iframe().dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(200);
    expect(figure().dataset["embedState"]).toBe("loaded");
  });

  it("a frame the page's policy refuses says so, offers the page and no pointless retry", () => {
    const { figure, iframe, status, retry } = mk();
    const event = new Event("securitypolicyviolation");
    Object.assign(event, {
      blockedURI: "https://www.youtube.com/embed/dQw4w9WgXcQ",
      effectiveDirective: "frame-src",
    });
    document.dispatchEvent(event);
    iframe().dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(200);
    expect(figure().dataset["embedState"]).toBe("blocked");
    expect(status()).toBe("This site can’t be shown inside the note.");
    expect(retry().hidden).toBe(true);
    const link = figure().querySelector<HTMLAnchorElement>(".satrain-embed__open");
    expect(link?.href).toBe(URL_YT);
    expect(link?.textContent).toBe("Open on YouTube");
  });

  it("gives up after the timeout with Try again, which loads a fresh frame without touching the document", () => {
    const { e, figure, iframe, status, retry } = mk();
    const before = JSON.stringify(e.getJSON());
    vi.advanceTimersByTime(EMBED_TIMEOUT_MS + 10);
    expect(figure().dataset["embedState"]).toBe("failed");
    expect(status()).toBe("This didn’t load.");
    expect(retry().hidden).toBe(false);
    const first = iframe();
    retry().click();
    expect(iframe()).not.toBe(first);
    expect(figure().dataset["embedState"]).toBe("loading");
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });

  it("offline waits, says so in Arabic too, and loads by itself when the network is back", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { figure, status } = mk("ar");
    expect(figure().dataset["embedState"]).toBe("offline");
    expect(status()).toBe("أنت غير متصل. سيظهر عند عودة الاتصال.");
    expect(figure().querySelector(".satrain-embed__open")?.textContent).toBe("افتح في YouTube");
    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    expect(figure().dataset["embedState"]).toBe("loading");
  });
});
