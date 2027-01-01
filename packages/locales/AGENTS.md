# @satrain/locales: notes for coding agents

The rules are in [`AGENTS.md`](https://github.com/jehaad1/satrain/blob/main/AGENTS.md) at the root of the repository. What the package does is in its `README.md`.

- `src/messages/<id>.json` holds the words. Everything in `src/languages/` and `src/loaders.ts` is written by a tool.
- A message added to the English of any package needs a word in every file here: `check` names what is missing.
- A new language is a row in `src/list.ts`, a file of words, `entries`, and an entry in `exports` of `package.json`.

```sh
node packages/tools/src/locales.ts check
node packages/tools/src/locales.ts entries
npm run test -w @satrain/locales
npm run build -w @satrain/locales
```
