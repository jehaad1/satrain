# @satrain/shadow

Read the [repository rules](https://github.com/jehaad1/satrain/blob/main/AGENTS.md) and the package README.

- The server and browser claim one host in the same order. Keep the preview until the live view is ready.
- Keep the mount module behind the dynamic import. The headless entry must work without React.
- Test browser and server conditions separately. Use `flushSync()` for signals.

```sh
npm run typecheck -w @satrain/shadow
npm run test -w @satrain/shadow
npm run build -w @satrain/shadow
```
