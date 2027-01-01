// Shared documents, as an app opens them. What an adapter is built from is in `@satrain/core/engine`.
export { createKernelExtension, type KernelPlugin } from "./adapter-kit.ts";
export { type OtSync, type OtSyncOptions, type OtTransport, openOtSync } from "./ot-client.ts";
