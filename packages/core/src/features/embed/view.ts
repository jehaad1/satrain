import { DOMSerializer, type ProseNode } from "../../kernel/index.ts";
import { drawnMark } from "../media/failure.ts";
import type { MEDIA_MARKS } from "../media/marks.ts";

/** Where an embedded frame is: drawing, shown, waiting for the network, gave up, or refused by the page's policy. */
export type EmbedState = "waiting" | "loading" | "loaded" | "offline" | "failed" | "blocked";

/** A frame that has not loaded after this long (counted from when it is on screen) is shown as failed. */
export const EMBED_TIMEOUT_MS = 15_000;
/** After `load`, how long a refusal by the page's policy (CSP `frame-src`) may still arrive before the frame shows. */
const SETTLE_MS = 150;

/** Texts of the cover (`embed.*`, `media.retry`); `open` takes `{site}`. */
export interface EmbedLabels {
  /** The one line that says how it stands ("" once it is there). */
  readonly status: (state: EmbedState) => string;
  readonly play: () => string;
  readonly retry: () => string;
  readonly open: (site: string) => string;
}

const NAMES: Readonly<Record<string, string>> = {
  youtube: "YouTube",
  vimeo: "Vimeo",
  loom: "Loom",
  figma: "Figma",
  spotify: "Spotify",
  soundcloud: "SoundCloud",
  twitch: "Twitch",
  codepen: "CodePen",
  "google-maps": "Google Maps",
  "google-document": "Google Docs",
  "google-spreadsheets": "Google Sheets",
  "google-presentation": "Google Slides",
  "google-forms": "Google Forms",
  miro: "Miro",
};

/** Pure: the drawn mark that stands for a provider's content: a film, a sound, or a page of another site. */
export function embedMarkKind(provider: string | null): keyof typeof MEDIA_MARKS {
  if (
    provider === "youtube" ||
    provider === "vimeo" ||
    provider === "loom" ||
    provider === "twitch"
  )
    return "video";
  if (provider === "spotify" || provider === "soundcloud") return "audio";
  return "page";
}

/** Pure: the name a person knows the site by ("YouTube"), else its host without `www.`. */
export function siteName(provider: string | null, url: string): string {
  const known = provider ? NAMES[provider] : undefined;
  if (known) return known;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Pure: the address as it reads in a note: no scheme, no `www.`, no trailing slash ("youtube.com/watch?v=…"). */
export function displayAddress(url: string): string {
  try {
    const u = new URL(url);
    const path = `${u.pathname}${u.search}`.replace(/\/$/, "");
    return `${u.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return url;
  }
}

/** The slice of a TipTap node-view renderer's props the embed view needs. */
export interface EmbedViewProps {
  readonly node: ProseNode;
  readonly HTMLAttributes: Record<string, unknown>;
  readonly editor: { readonly options: { readonly element?: HTMLElement | null } };
}

/** What PM expects from a node view. */
export interface EmbedDomView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement | null;
  update(node: ProseNode): boolean;
  ignoreMutation(mutation: { readonly target: Node; readonly type: string }): boolean;
  stopEvent(event: Event): boolean;
  destroy(): void;
}

/** Inputs of {@link embedView} supplied by the node definition. */
export interface EmbedViewConfig {
  /** The same structure `renderHTML` produces. */
  readonly render: (node: ProseNode, html: Record<string, unknown>) => unknown;
  readonly labels: EmbedLabels;
  /** A validated frame held back until the reader asks for it. */
  readonly pending: { readonly attrs: Record<string, string>; allow(): boolean } | null;
}

function nextFrame(
  doc: Document,
  current: HTMLIFrameElement | null,
  pending: EmbedViewConfig["pending"],
): HTMLIFrameElement {
  if (current) return current.cloneNode() as HTMLIFrameElement; // as-ok: a clone of an iframe
  const frame = doc.createElement("iframe");
  if (pending)
    for (const [name, value] of Object.entries(pending.attrs)) frame.setAttribute(name, value);
  return frame;
}

function cover(
  doc: Document,
  provider: string | null,
  site: string,
  url: string,
  labels: EmbedLabels,
) {
  const root = doc.createElement("div");
  root.className = "satrain-embed__cover";
  root.contentEditable = "false";
  const mark = drawnMark(doc, embedMarkKind(provider), "satrain-embed__mark");
  const text = doc.createElement("span");
  text.className = "satrain-embed__text";
  const name = doc.createElement("span");
  name.className = "satrain-embed__site";
  name.dir = "auto";
  name.textContent = site;
  const address = doc.createElement("span");
  address.className = "satrain-embed__address";
  address.dir = "ltr";
  address.textContent = displayAddress(url);
  address.title = url;
  text.append(name, address);
  const status = doc.createElement("span");
  status.className = "satrain-embed__status";
  status.setAttribute("role", "status");
  const actions = doc.createElement("span");
  actions.className = "satrain-embed__actions";
  const retry = doc.createElement("button");
  retry.type = "button";
  retry.className = "satrain-media__retry satrain-embed__retry";
  retry.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection in the editor
  const open = doc.createElement("a");
  open.className = "satrain-embed__open";
  open.contentEditable = "false";
  open.href = url;
  open.target = "_blank";
  open.rel = "noopener noreferrer nofollow";
  actions.append(retry, open);
  root.append(mark, text, status, actions);
  const say = (state: EmbedState): void => {
    status.textContent = labels.status(state);
    retry.textContent = state === "waiting" ? labels.play() : labels.retry();
    open.textContent = labels.open(site);
  };
  return { root, say, retry, actions, open };
}

/**
 * An embed's frame with a real state around it (EC-EMB-14). Until the provider's page has loaded, a soft card in the
 * note's own colors and type stands in for it, centered in the frame's own reserved size: a drawn mark of what it holds
 * (a film, a sound, a page), the site's name and the address, with a quiet shimmer. A frame that does
 * not load in {@link EMBED_TIMEOUT_MS}, that the page's own policy refuses (CSP `frame-src`, seen through
 * `securitypolicyviolation`), or that waits for the network says so in one line, with "Try again" (not for a refusal,
 * which a retry cannot change) and a link to the page. Back online, an offline frame loads by itself.
 */
export function embedView(
  config: EmbedViewConfig,
  props: EmbedViewProps,
  rendered?: { readonly dom: Node; readonly contentDOM?: HTMLElement | null },
): EmbedDomView {
  const doc = props.editor.options.element?.ownerDocument ?? globalThis.document;
  const win = doc.defaultView;
  // `rendered`: the figure the editor already shows while this chunk was on its way (the lazy node view).
  const { dom, contentDOM } =
    rendered ??
    DOMSerializer.renderSpec(
      doc,
      config.render(props.node, props.HTMLAttributes) as never, // as-ok: the DOMOutputSpec renderHTML builds
    );
  const figure = dom as HTMLElement; // as-ok: the spec's root is a <figure>
  const frame = figure.querySelector<HTMLElement>(".satrain-media__frame");
  let iframe = frame?.querySelector("iframe") ?? null;
  const url = typeof props.node.attrs["url"] === "string" ? props.node.attrs["url"] : null;
  const cleanups: (() => void)[] = [];
  let card: ReturnType<typeof cover> | null = null;
  let shown: EmbedState = "loading";
  let said = config.labels.retry();

  const { pending } = config;
  if (frame && (iframe || pending) && url) {
    if (pending) {
      frame.replaceChildren();
      figure.dataset["clickToLoad"] = "";
    }
    const provider = figure.dataset["provider"] ?? null;
    const site = siteName(provider, url);
    card = cover(doc, provider, site, url, config.labels);
    frame.append(card.root);
    const { say, retry, open, actions } = card;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settle: ReturnType<typeof setTimeout> | null = null;
    let seen = false;
    const clear = (): void => {
      if (timer) clearTimeout(timer);
      if (settle) clearTimeout(settle);
      timer = null;
      settle = null;
    };
    const set = (state: EmbedState): void => {
      figure.dataset["embedState"] = state;
      shown = state;
      say(state);
      retry.hidden = state !== "offline" && state !== "failed" && state !== "waiting";
      if (pending) {
        const outside = state === "loading" || state === "loaded";
        if (outside && open.parentElement !== figure) frame.after(open);
        if (!outside && open.parentElement !== actions) actions.append(open);
      }
      if (state !== "loading") clear();
    };
    const origin = (() => {
      try {
        return new URL(iframe?.src ?? pending?.attrs["src"] ?? "").origin;
      } catch {
        return null;
      }
    })();
    const arm = (): void => {
      if (timer || figure.dataset["embedState"] !== "loading") return;
      timer = setTimeout(() => set("failed"), EMBED_TIMEOUT_MS);
    };
    const onLoad = (): void => {
      if (figure.dataset["embedState"] !== "loading") return;
      if (settle) clearTimeout(settle);
      settle = setTimeout(() => {
        if (figure.dataset["embedState"] === "loading") set("loaded");
      }, SETTLE_MS);
    };
    const wire = (el: HTMLIFrameElement): void => el.addEventListener("load", onLoad);
    const start = (): void => {
      clear();
      if (win?.navigator && win.navigator.onLine === false) {
        set("offline");
        return;
      }
      set("loading");
      if (seen) arm();
    };
    const reload = (event?: Event): void => {
      if (shown === "loading" || shown === "loaded" || shown === "blocked") return;
      const focus = !!event || doc.activeElement === retry;
      if (pending && !pending.allow()) {
        set("blocked");
        if (focus) open.focus({ preventScroll: true });
        return;
      }
      const next = nextFrame(doc, iframe, pending);
      wire(next);
      if (iframe) iframe.replaceWith(next);
      else frame.prepend(next);
      iframe = next;
      start();
      if (focus) (retry.hidden ? next : retry).focus({ preventScroll: true });
    };
    retry.addEventListener("click", reload);
    cleanups.push(() => retry.removeEventListener("click", reload));
    if (iframe) wire(iframe);
    // A refusal by the page's policy is reported to the document, not to the frame.
    const onViolation = (e: SecurityPolicyViolationEvent): void => {
      if (
        !iframe ||
        !origin ||
        !/^(frame|child|default)-src/.test(e.effectiveDirective || e.violatedDirective)
      )
        return;
      try {
        if (new URL(e.blockedURI).origin !== origin) return;
      } catch {
        return;
      }
      set("blocked");
    };
    doc.addEventListener("securitypolicyviolation", onViolation);
    cleanups.push(() => doc.removeEventListener("securitypolicyviolation", onViolation));
    if (win) {
      const onOnline = (): void => {
        if (figure.dataset["embedState"] === "offline") reload();
      };
      const onOffline = (): void => {
        if (figure.dataset["embedState"] === "loading") set("offline");
      };
      win.addEventListener("online", onOnline);
      win.addEventListener("offline", onOffline);
      cleanups.push(() => {
        win.removeEventListener("online", onOnline);
        win.removeEventListener("offline", onOffline);
      });
    }
    // The frame loads lazily: its clock starts once it is near the screen (at once where that cannot be known).
    const IO = win && "IntersectionObserver" in win ? win.IntersectionObserver : null;
    if (IO) {
      const io = new IO(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            seen = true;
            arm();
            io.disconnect();
          }
        },
        { rootMargin: "200px" },
      );
      io.observe(frame);
      cleanups.push(() => io.disconnect());
    } else seen = true;
    if (pending) set("waiting");
    else start();
    cleanups.push(clear);
  }

  let current = props.node;
  return {
    dom: figure,
    contentDOM: contentDOM ?? null,
    update(node) {
      if (!node.sameMarkup(current)) return false; // a new address rebuilds the view (and its frame)
      current = node;
      const words = config.labels.retry();
      if (words !== said) card?.say(shown); // the editor speaks another language now
      said = words;
      return true;
    },
    // Only the caption is editable content; the state attribute, the cover and a reloaded frame are ours.
    ignoreMutation: (m) => !(contentDOM?.contains(m.target) ?? false) && m.type !== "selection",
    stopEvent: (event) => {
      const actions = card?.actions;
      return (
        event.target instanceof Node &&
        (event.target === card?.open || (!!actions && actions.contains(event.target)))
      );
    },
    destroy: () => {
      for (const c of cleanups.splice(0)) c();
    },
  };
}
