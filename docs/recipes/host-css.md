# Living with host CSS

A page often has styles of its own that change lists, headings and buttons everywhere. This page helps you pick the right stylesheet so the editor looks as it should.

| Your page has | Use |
| --- | --- |
| No reset, or rules on plain elements such as `h1` and `button` (a new Vite app) | `@satrain/styles/satrain.css` |
| Tailwind 4 | `satrain.css`, with the order of layers below |
| Tailwind 3, normalize.css or another reset outside a layer | `satrain.flat.css`, after the reset. `satrain.css` works too, unless the reset names attributes such as `[type="button"]` |
| Rules with `!important` on everything | A shadow root |

## Tailwind 4

```css
/* app/globals.css: the order must come first */
@layer theme, base, satrain, components, utilities;
@import "tailwindcss";
@import "@satrain/styles/satrain.css";
```

Your utilities come last, so they win over the editor.

## Tailwind 3 and other resets

```ts
import "./globals.css";                    // has the reset
import "@satrain/styles/satrain.flat.css";     // after it
```

`satrain.css` keeps its rules in a cascade layer, so any class of yours beats them. It guards the editor from rules on plain elements only. `satrain.flat.css` has the same rules without layers, and stronger resets lose too. Both look the same.

The price is that your own rules need a stronger selector to change the editor. The `classNames` prop helps there.

## A shadow root

```tsx
// The stylesheet as text, in Vite
import css from "@satrain/styles/satrain.css?inline";
import { Editor } from "@satrain/react";

<Editor preset="blocks" shadow={{ styles: [css] }} />
```

Nothing from the page gets in, and nothing gets out. Load fonts in the page itself, because a shadow root cannot load them. The font variables still work.

## What was tested

The results come from small copies of these resets, not from the real packages of Tailwind and normalize.css.
