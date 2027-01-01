import type { SatrainEditor } from "@satrain/core";
import { flushSync, useSignal } from "@shadow-js/core";
import { ErrorBoundary, hydrate, render } from "@shadow-js/web";
import { renderToString } from "@shadow-js/web/server";
import { afterEach, expect, it, vi } from "vitest";
import { Content, Editor, type EditorProps } from "../src/index.ts";
import { Editor as ServerEditor } from "../src/server.ts";

function container(): HTMLElement {
  return document.body.appendChild(document.createElement("div"));
}
afterEach(() => {
  document.body.replaceChildren();
});

it("EC-LOC-05 updates a single live prop, keeps typing, and delivers the last change", async () => {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const [mode, change] = useSignal<"edit" | "readOnly">("edit");
  const [theme, paint] = useSignal<"dark" | "light">("light");
  const [locale, speak] = useSignal("en");
  const [content, replace] = useSignal("first");
  const mounted = vi.fn();
  const saved = vi.fn();
  const host = container();
  const dispose = render(
    () =>
      Editor({
        editor: receive,
        theme,
        get mode() {
          return mode();
        },
        locale,
        get content() {
          return content();
        },
        contentType: "text",
        onMount: mounted,
        onChange: (e) => saved(e.getText()),
      }),
    host,
  );
  replace("second");
  paint("dark");
  flushSync();
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(mounted).toHaveBeenCalledTimes(1));
  const live = editor();
  if (!live) throw new Error("Missing editor");
  expect(live.getText()).toBe("first");
  expect(host.querySelector(".satrain-root")?.getAttribute("data-satrain-theme")).toBe("dark");
  live.commands.insertText("hello ");
  change("readOnly");
  speak("ar");
  paint("light");
  replace("third");
  flushSync();
  expect(live.mode).toBe("readOnly");
  await vi.waitFor(() => expect(live.locale).toBe("ar"));
  await vi.waitFor(() =>
    expect(host.querySelector("[contenteditable]")?.getAttribute("dir")).toBe("rtl"),
  );
  expect(live.getText()).toBe("hello first");
  expect(live.activeState().canUndo).toBe(true);
  expect(editor()).toBe(live);
  expect(mounted).toHaveBeenCalledTimes(1);
  dispose();
  expect(editor()).toBeNull();
  expect(saved).toHaveBeenLastCalledWith("hello first");
  await vi.waitFor(() => expect(live.isDestroyed).toBe(true));
});

it("cancels a pending mount and keeps two independent editors", async () => {
  const host = container();
  const gone = vi.fn();
  const dispose = render(() => Editor({ editor: gone }), host);
  flushSync();
  dispose();
  const first = vi.fn();
  const second = vi.fn();
  const close = render(() => [Editor({ editor: first }), Editor({ editor: second })], host);
  await vi.waitFor(() => expect(host.querySelectorAll("[contenteditable]")).toHaveLength(2));
  expect(gone).not.toHaveBeenCalled();
  expect(first.mock.calls[0]?.[0]).not.toBe(second.mock.calls[0]?.[0]);
  close();
  expect(first).toHaveBeenLastCalledWith(null);
  expect(second).toHaveBeenLastCalledWith(null);
});

it("EC-SSR-01 hydrates the same host, keeps Arabic visible until mount, and swaps once", async () => {
  const props: EditorProps = {
    locale: "ar",
    content: "مسودة",
    contentType: "text",
    preset: "document",
  };
  const html = renderToString(() => ServerEditor(props));
  expect(html).toBe(renderToString(() => ServerEditor(props)));
  const host = container();
  host.append(document.createRange().createContextualFragment(html));
  const outer = host.firstElementChild;
  expect(host.querySelector(".satrain-editor-body > .satrain-prose")?.textContent).toBe("مسودة");
  expect(host.querySelector("[contenteditable]")).toBeNull();
  expect(host.querySelector('[dir="rtl"]')).not.toBeNull();
  expect(host.querySelector(".satrain-toolbar")).not.toBeNull();
  const recover = vi.fn();
  const dispose = hydrate(() => Editor(props), host, { onRecoverableError: recover });
  expect(host.firstElementChild).toBe(outer);
  expect(host.textContent).toContain("مسودة");
  await vi.waitFor(() =>
    expect(host.querySelector("[contenteditable]")?.textContent).toBe("مسودة"),
  );
  expect(host.querySelectorAll(".satrain-prose")).toHaveLength(1);
  expect(recover).not.toHaveBeenCalled();
  dispose();
});

it("routes asynchronous creation errors to the surrounding boundary", async () => {
  const host = container();
  const dispose = render(
    () =>
      ErrorBoundary({
        fallback: "caught",
        get children() {
          return Editor({ content: "{" });
        },
      }),
    host,
  );
  await vi.waitFor(() => expect(host.textContent).toBe("caught"));
  dispose();
});

it("renders reactive static HTML without an editable surface", () => {
  const host = container();
  const [text, change] = useSignal("مرحبا");
  const dispose = render(
    () =>
      Content({
        get content() {
          return text();
        },
        contentType: "text",
        dir: "rtl",
      }),
    host,
  );
  expect(host.querySelector('[dir="rtl"] .satrain-prose')?.textContent).toBe("مرحبا");
  change("<script>text</script>");
  flushSync();
  expect(host.textContent).toBe("<script>text</script>");
  expect(host.querySelector("script,[contenteditable]")).toBeNull();
  dispose();
});

it("reads a content signal once, including when the page changes before the download", async () => {
  const host = container();
  const [content, change] = useSignal("original");
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const dispose = render(() => Editor({ content, contentType: "text", editor: receive }), host);
  change("replacement");
  flushSync();
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(editor()?.getText()).toBe("original"));
  dispose();
});

it("leaves unrelated prop getters alone when mode changes", async () => {
  const host = container();
  const [mode, change] = useSignal<"edit" | "readOnly">("edit");
  const theme = vi.fn((): "dark" => "dark");
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const dispose = render(
    () =>
      Editor({
        get theme() {
          return theme();
        },
        mode,
        editor: receive,
      }),
    host,
  );
  await vi.dynamicImportSettled();
  const first = theme.mock.calls.length;
  expect(first).toBeGreaterThan(0);
  change("readOnly");
  flushSync();
  expect(editor()?.mode).toBe("readOnly");
  expect(theme).toHaveBeenCalledTimes(first);
  dispose();
});
