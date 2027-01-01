# @satrain/styles

The stylesheet of Satrain (سطرين). It uses CSS logical properties for left-to-right and right-to-left layouts and includes light and dark themes.

```ts
import "@satrain/styles/satrain.css";
```

| Import | For |
| --- | --- |
| `@satrain/styles/satrain.css` | Most apps. The rules live in the cascade layer `satrain`, so your classes win |
| `@satrain/styles/satrain.flat.css` | Pages with a reset outside a layer, such as Tailwind 3. Import it after the reset |
| `@satrain/styles/*.css` | Single parts, if you want to pick: `tokens.css`, `base.css`, `content.css`, `ui.css`, `together.css`, `comments.css`, `chat.css`, `ai.css` and the files that start with `database` |

Change the look with variables that start with `--satrain-`. [All style variables](../../docs/generated/reference/tokens.md) lists them.

[Installing](../../INSTALL.md) shows how to add the packages to your app. The guides are [Styling](../../docs/guide/styling.md) and [Living with host CSS](../../docs/recipes/host-css.md).

[Changelog](https://satrain.jehaad.com/changelog/)
