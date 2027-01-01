# Tooling

## 1. Tools

npm workspaces, Turborepo for the task graph, Biome for lint and format, tsdown for builds, Vitest and fast-check for tests, Playwright for browsers, Changesets for versions, lefthook for git hooks. The lockfile decides: use `npm ci`.

## 2. Packages

Each package is built one file per module, so that an app drops the modules it does not use. Types come from `isolatedDeclarations`. `@satrain/styles` is built by a small script that joins the parts, checks the layers and writes the flat version.

## 3. Local checks

Use Node 22.18 or later in the 22 series and Node 24. Run `npm ci` and `npx --no-install playwright install` once. If Node 22 is active, point `NODE24_BIN` at the directory with the other executable. With Node 24 active, set `NODE22_BIN` instead.

```sh
NODE24_BIN="$HOME/.nvm/versions/node/$(nvm version 24)/bin" npm run check:all
```

The command stops on failure. It lints, builds and checks types, runs unit tests on both versions, checks packages, sizes and generated files, and installs the packed files in a clean app. It checks dependencies with `npm audit`, `npm audit signatures` and `npm outdated`. It also runs 5,000 fuzz cases per configured property, Chromium, WebKit, Firefox, two phone profiles, performance checks and the framework examples. Registry access is required. Nothing is published.

## 4. Release checks

`npm run release:dry` does everything a release would check: package lint, type resolution, the contents of the packed files, changesets and license notices. `npm run smoke:install` installs the packed files into a clean app, checks its types, bundles it and imports it in Node. `npm run sbom` writes a CycloneDX list of the runtime dependencies and `THIRD_PARTY_NOTICES.md`.

All packages have the same version. [`versioning.md`](versioning.md) says what a version promises.
