# @satrain/core: notes for coding agents

The rules are in [`AGENTS.md`](https://github.com/jehaad1/satrain/blob/main/AGENTS.md) at the root of the repository. What the package does is in its `README.md`.

```sh
npm run test -w @satrain/core
npm run typecheck -w @satrain/core
npm run build -w @satrain/core
```

- No `window`, `document` or `localStorage`. Use `ctx.env` and a `KeyValueStore`.
- Import TipTap and ProseMirror only under `kernel/`.
- Keep state on the editor and not in a module.
