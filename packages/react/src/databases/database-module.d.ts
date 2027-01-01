// What this package uses of `@satrain/database`, declared here because that package is built after this one (it needs
// this one's types). It is loaded with `import()` only, and none of its types may appear in this package's own.
declare module "@satrain/database" {
  export const DatabaseBlocks: import("react").ComponentType<{ readonly fallback?: boolean }>;
}
