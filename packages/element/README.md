# @satrain/element

Use Satrain as a custom element in Vue, Svelte, Angular, Solid or plain HTML. It includes React and the stylesheet. With a bundler, import the package once:

```html
<script type="module">
  import "@satrain/element";
</script>

<satrain-editor name="body" placeholder="Write something"></satrain-editor>
```

Or from code:

```ts
import { mountEditor } from "@satrain/element";

export function mountNote(host: HTMLElement) {
  const mounted = mountEditor(host, {
    onMount: (editor) => editor.focus(),
    onChange: (change) => localStorage.setItem("note", JSON.stringify(change.getJSON())),
  });
  mounted.update({ theme: "dark" });
  return () => mounted.destroy();
}
```

## The element

| Attribute | Property | What it does |
| --- | --- | --- |
| `value` | `value` | The document as text |
| `format` | `format` | What `value` holds: `json` (default, keeps everything), `html`, `markdown` or `text` |
| | `json` | The document as an object |
| | `editor` | The editor: commands, selection, search |
| | `options` | Everything `mountEditor` takes |
| `name`, `required`, `disabled`, `readonly` | the same, `readOnly` | As for a `<textarea>` |
| `preset`, `theme`, `locale`, `placeholder` | in `options` | As in `<Editor>` |
| `dir`, `frame`, `width` | in `options` | `rtl` or `ltr`, `box` or `none`, and `narrow`, `wide` or `full` |
| `toolbar`, `status-bar` | `options.toolbar`, `options.statusBar` | Show the toolbar or status bar. Set the attribute to `"off"` to hide it |
| `aria-label` | `options.ariaLabel` | Accessible name of the editor |
| `autofocus` | | Puts the caret at the end |
| `shadow` | in `options` | Draws in a shadow root, for a page with `!important` on everything |
| `styles="off"` | in `options` | You load the stylesheet yourself |

Events: `input` when the document changed and the person paused, `change` when the focus leaves after a change, `satrain-ready` with the editor in `detail`, `satrain-error` when a value could not be read.

Databases are in the `/` menu and are kept inside the document. Their code is fetched when a document has one or somebody picks one. `options = { databases: { adapter } }` uses your own store, `options = { databases: false }` leaves them out.

HTML inside the element is the first document. The browser reads it before the editor does, so put only HTML of your own there. What other people wrote goes into `value` with `format="html"`, which is cleaned first. The language comes from the nearest `lang`.

## In a framework

| | |
| --- | --- |
| Vue | `<satrain-editor v-model="note" format="html" />`, and `isCustomElement: (tag) => tag === "satrain-editor"` in the Vue plugin |
| Svelte | `<satrain-editor value={note} oninput={(e) => (note = e.currentTarget.value)} />` |
| Angular | `schemas: [CUSTOM_ELEMENTS_SCHEMA]`, then `<satrain-editor [value]="note" (input)="note = $any($event.target).value">` |
| Solid | `<satrain-editor prop:value={note()} on:input={(e) => setNote(e.currentTarget.value)} />` |
| React | Use `@satrain/react` |

Running examples: [plain HTML](../../apps/examples/html), [Vue](../../apps/examples/vue), [Svelte](../../apps/examples/svelte).

## Without a build tool

`dist/standalone` is a folder with everything inside. Put it on your server:

```html
<script type="module" src="/satrain/satrain.js"></script>
<satrain-editor></satrain-editor>
```

React and the rest load with it. You do not install or see them. If your app already has React 18.3 or 19, the normal import uses that one.

[Changelog](https://satrain.jehaad.com/changelog/)
