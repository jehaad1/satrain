# Expo DOM example (`@satrain/expo`)

A minimal Expo Router app that hosts Satrain inside a `"use dom"` component: `components/RichEditor.dom.tsx` (the webview side),
`app/index.tsx` (the native screen: safe area, color scheme, snapshot reads), `lib/native.ts` (the host actions: signing uploads,
mention search, auth token, saving). The walkthrough is `docs/recipes/expo.md`.

## Status: read this first

* **Not run on a device or a simulator.** Check it on real hardware (IME, dictation, keyboard, WKWebView).
* **What IS verified**: the Satrain side compiles against the current `@satrain/*` types: `packages/expo/tests/example.test.ts`
  type-checks `components/RichEditor.dom.tsx`, `app/index.tsx` and `lib/native.ts` against `stubs/expo.d.ts` (minimal stand-ins
  for the Expo / React Native APIs the example touches), so an API change in `@satrain/expo` breaks that test rather than this
  example silently. The Expo-specific parts (`expo/dom`, `expo-router`, config plugins, native versions) are as documented by Expo
  and are **unverified** here; pin the versions in `package.example.json` to your SDK.

## Run it

This folder deliberately has no `package.json` (the repository's workspaces would try to install Expo into the monorepo
lockfile). Copy it out:

```sh
cp -r apps/examples/expo-dom ~/satrain-expo-dom && cd ~/satrain-expo-dom
mv package.example.json package.json && rm -r stubs     # stubs are only for this repo's type test
npm install                                              # @satrain/* resolve to file: paths, adjust to your registry
npx expo start
```

Then replace the `https://your-api.example` calls in `lib/native.ts` with your backend. The AI proxy token comes from
`getAuthToken`; the model key never reaches the app (`docs/recipes/openrouter-proxy.md`).
