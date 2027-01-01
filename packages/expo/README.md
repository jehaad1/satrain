# @satrain/expo

Satrain (سطرين) in an Expo app. The editor runs in a DOM component, and the native side talks to it with JSON and async functions. The bridge is experimental. Tests simulate the native side. Check it on your target devices before shipping.

| Entry | Runs in | What it has |
| --- | --- | --- |
| `@satrain/expo` | The native side and the web view | Types, `checkDomProps`, `createSnapshotClient`, `createDomHandle`, `uploaderFromActions`, `keyValueFromActions` |
| `@satrain/expo/dom` | The web view | `DomEditor` |

Three rules of the bridge:

- Props are JSON.
- Functions are async. The known ones are `onChange`, `signUpload`, `searchUsers`, `searchPages`, `getAuthToken` and `onEvent`.
- Methods on the ref return nothing. To read the document, use `createSnapshotClient`.

[Installing](../../INSTALL.md) shows how to add the packages to your app. The whole setup is in [Expo](../../docs/recipes/expo.md).

[Changelog](https://satrain.jehaad.com/changelog/)
