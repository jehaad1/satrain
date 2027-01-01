/** Package version marker (kept in sync by Changesets). */
export const VERSION: string = "0.1.0";

export type {
  ApplyOptions,
  ApplyReport,
  EditorManifest,
  Operation,
  OperationError,
  RangeMarkdown,
  SerializedBlock,
} from "./agent/index.ts";
export {
  buildManifest,
  documentJsonSchema,
  manifestToPrompt,
  operationSchemas,
} from "./agent/index.ts";
export * from "./api-features.ts";
export * as build from "./builders/index.ts";
export type {
  AttachmentTray,
  ChatAttachment,
  ChatComposer,
  ChatComposerOptions,
  ChatComposerState,
  ChatLimits,
  ChatMessage,
  ChatOver,
  Connectivity,
  DraftSync,
  KeyEventLike,
  Outbox,
  OutboxItem,
  OutboxOptions,
  OutboxStatus,
  SubmitBlock,
  SubmitOutcome,
  TrayItem,
  TrayReject,
  TrayStatus,
  TypingClock,
  TypingReporter,
} from "./chat/index.ts";
export {
  createAttachmentTray,
  createChatComposer,
  createDraftSync,
  createOutbox,
  createOutboxHub,
  createTypingReporter,
  type LockApi,
  type OutboxCommand,
  type OutboxCoordinator,
  type WebCoordinatorEnv,
  webOutboxCoordinator,
} from "./chat/index.ts";
export { scanThreads, threadsAt } from "./comments/anchors.ts";
export type { CommentsApi, CommentTarget } from "./comments/api.ts";
export {
  createMemoryCommentStore,
  type MemoryCommentStoreOptions,
} from "./comments/memory-store.ts";
export type {
  Comment,
  CommentAction,
  CommentStore,
  Thread,
  ThreadAnchor,
  ThreadId,
  ThreadRange,
} from "./comments/types.ts";
export type { A11yIssue } from "./diagnostics/a11y.ts";
export { lintAccessibility } from "./diagnostics/a11y.ts";
export type {
  CircuitBreaker,
  DiagnoseIssue,
  DiagnoseReport,
  FlightLog,
  KeyContext,
  KeyTrace,
  Metrics,
  ReplayResult,
} from "./diagnostics/index.ts";
export {
  createCircuitBreaker,
  createFlightRecorder,
  diagnose,
  explainKey,
  replay,
} from "./diagnostics/index.ts";
export type { Compiled, ContentImporters, SchemaOptions } from "./editor/compile.ts";
export { compile } from "./editor/compile.ts";
export type { EmbedsApi, LinkTarget } from "./editor/embeds-api.ts";
export type { EngineServices } from "./editor/engine-services.ts";
export type { FlagsApi } from "./editor/flags-api.ts";
export type { GhostApi } from "./editor/ghost-api.ts";
export { asOneStep } from "./editor/one-step.ts";
export type {
  ActiveState,
  BlockInput,
  BlockOpts,
  BlockRef,
  BlocksApi,
  CanCommands,
  ChainCommands,
  CommandName,
  EditorOptions,
  Position,
  SatrainCommandArgs,
  SatrainCommands,
  SatrainEditor,
  SelectionInfo,
  SelectionRange,
} from "./editor/types.ts";
export type {
  InsertFilesResult,
  MeasureFile,
  ResumeResult,
  StoredFile,
  UploadSettings,
  UploadState,
  UploadsApi,
} from "./editor/uploads-api.ts";
export { isPublicFetchUrl } from "./embeds-ssrf.ts";
export type { BookmarkMeta, BookmarkResolver } from "./embeds-types.ts";
export { createEmitter, type Emitter, type Unsubscribe } from "./events/emitter.ts";
export type {
  BlockChange,
  ChangeEvent,
  ChangeSource,
  EditorMode,
  EventMap,
  ExportOptions,
  NoticeEvent,
  PasteEvent,
  UrlPasteEvent,
} from "./events/types.ts";
export type { HeadlessApplyResult } from "./headless/apply-operations.ts";
export * from "./i18n/public.ts";
export { asBlockId, type BlockId, createIdGenerator, isBlockId } from "./ids/generate.ts";
export { type Clock, type Logger, type Rng, systemClock } from "./internal/env.ts";
export {
  assertNever,
  SatrainError,
  type SatrainErrorCode,
  toSatrainError,
} from "./internal/errors.ts";
export {
  isRecord,
  type JSONObject,
  type JSONValue,
  jsonEqual,
  stableStringify,
} from "./internal/json.ts";
export type { Result } from "./internal/result.ts";
export { err, ok, unwrap } from "./internal/result.ts";
export { seededRng } from "./internal/seeded-rng.ts";
export type { BlockNoteImport } from "./io/blocknote.ts";
export { importBlockNote } from "./io/blocknote.ts";
export type {
  ContentEngine,
  ContentType,
  Exported,
  HtmlOptions,
  LoadResult,
} from "./io/content-engine.ts";
export type { DecodedText } from "./io/decode.ts";
export { decodeText } from "./io/decode.ts";
export type { FidelityReport, FormatName, Loss } from "./io/fidelity.ts";
export { FidelityError, fidelityReport } from "./io/fidelity.ts";
export { startsFormula } from "./io/formula-start.ts";
export type {
  ImportedPackage,
  LosslessHtmlImport,
  PackageContents,
  PackageManifest,
  ZipEntry,
} from "./io/lossless/index.ts";
export {
  crc32,
  exportHtmlLossless,
  exportPackage,
  importHtmlLossless,
  importPackage,
  readZip,
  writeZip,
} from "./io/lossless/index.ts";
export type { CountOptions, TextStats } from "./io/stats.ts";
export { countGraphemes, countWords, textStats } from "./io/stats.ts";
export type { DeltaOptions } from "./journal/delta-log.ts";
export type { Journal, JournalOptions, JournalRecord, JournalWrite } from "./journal/journal.ts";
export { createJournal } from "./journal/journal.ts";
export type { JournalSettings, RecoveryApi, RecoveryInfo } from "./journal/wire.ts";
export type { KernelExtension } from "./kernel/index.ts";
export { cleanPastedHtml, detectSource } from "./paste/clean/index.ts";
export {
  looksLikeMarkdown,
  looksLikeTsv,
  markdownSignals,
  parseTsv,
  textToHtml,
  urlsOnly,
} from "./paste/detect.ts";
export { fileDropGap } from "./paste/drop-gap.ts";
export type { PasteOutcome } from "./paste/execute.ts";
export { planPaste } from "./paste/plan.ts";
export type {
  ClipboardPayload,
  PasteHookContext,
  PasteHooks,
  PasteOptions,
  PastePlan,
  PasteSettings,
  PasteSlice,
  PasteSource,
  PasteTarget,
} from "./paste/types.ts";
export type { ClipboardApi, CopyFormat } from "./paste/wire.ts";
export type {
  Policy,
  PolicyAction,
  PolicyAuditEvent,
  PolicyContext,
  PolicyDecision,
  RedactPurpose,
} from "./policy/index.ts";
export { composePolicies, createPolicyGuard, redactDoc } from "./policy/index.ts";
export { createRedactor, PII_RULES } from "./policy/redact.ts";
export { presenceColors } from "./presence/ink.ts";
export { PRESENCE_META, presenceExtension } from "./presence/layer.ts";
export { locateBlocks } from "./presence/locate.ts";
export {
  resolveStablePoint,
  type StablePoint,
  selectionFor,
  stableSelection,
  toStablePoint,
} from "./presence/stable-range.ts";
export { attachPresence, type PresenceWiring } from "./presence/wire.ts";
export * from "./registry/keymap/public.ts";
export type { PresetName } from "./registry/presets.ts";
export { PRESETS } from "./registry/presets.ts";
export type {
  AgentDescriptor,
  AnyFeature,
  BlockAttrKey,
  Env,
  FeatureContext,
  FeatureDefinition,
  FeatureGroup,
  FeatureId,
  FeatureOptionsMap,
  FeaturesConfig,
  MarkAttrsMap,
  NodeAttrsMap,
  PresetDefinition,
} from "./registry/types.ts";
export { defineFeature } from "./registry/types.ts";
export { canonicalize, compactJSON } from "./schema/compact-json.ts";
export { CURRENT_SCHEMA_VERSION } from "./schema/constants.ts";
export type { Issue } from "./schema/issues.ts";
export type { Limits } from "./schema/limits.ts";
export { DEFAULT_LIMITS } from "./schema/limits.ts";
export type { Migration } from "./schema/migrate.ts";
export { migrateDoc } from "./schema/migrate.ts";
export { isAllowedUrl, sanitizeUrl } from "./schema/url-policy.ts";
export type { Highlights } from "./search/highlight.ts";
export type {
  Match,
  Replacement,
  ReplaceReport,
  SearchEngine,
  SearchMode,
  SearchQuery,
  SearchResult,
  SearchScope,
  SearchSession,
  SearchTextOptions,
} from "./search/index.ts";
export {
  applyCase,
  createSearchEngine,
  createSearchSession,
  expandTemplate,
  fold,
  toSearchText,
} from "./search/index.ts";
export {
  agentService,
  builtinServices,
  journalService,
  searchService,
  sortService,
} from "./services.ts";
export type { KeyKind, SortOptions, SortRefusal, SortReport } from "./sorting/index.ts";
export { detectKeyType, sortChildren, sortReport, toDate, toNumber } from "./sorting/index.ts";
export type {
  ChannelLike,
  ChunkedStoreOptions,
  DocMeta,
  DocumentStore,
  KeyValueStore,
  LeaderDocumentStore,
  LeaderStoreOptions,
  LoadedDoc,
  LockManagerLike,
  MergeConflict,
  MergeConflictKind,
  MergeOptions,
  MergeResult,
  ReconcilableEditor,
  ReconcileRemoteOptions,
  ReconcileRemoteResult,
  SaveMismatch,
  SaveResult,
  ScratchStore,
  Slice,
  SliceDefinition,
  SliceStore,
  StorageLike,
  StorePurpose,
  StoreRegistry,
  VerifiedStoreOptions,
  VersionMeta,
  WriterElection,
  WriterElectionOptions,
} from "./stores/index.ts";
export {
  chunkedDocumentStore,
  composeDocumentStores,
  createScratchStore,
  createSliceStore,
  createStoreRegistry,
  createWriterElection,
  encrypted,
  hashJSON,
  indexedDbKeyValue,
  leaderDocumentStore,
  memoryDocumentStore,
  memoryKeyValue,
  mergeDocuments,
  mirrorStores,
  namespaced,
  reconcileRemote,
  verifiedDocumentStore,
  webStorageKeyValue,
} from "./stores/index.ts";
export * from "./sync/public.ts";
export {
  createStore,
  type PresenceAdapter,
  type PresenceUser,
  type StableRange,
  type Store,
  type SyncAdapter,
  type SyncCapabilities,
  type SyncHost,
  type SyncStatus,
  type UserRef,
  type WritableStore,
} from "./sync/types.ts";
export type { BlobStore, IndexedDbBlobOptions, PersistedBlob } from "./uploads/blob-store.ts";
export { indexedDbBlobStore, memoryBlobStore } from "./uploads/blob-store.ts";
export {
  createEndpointUploader,
  type EndpointUploaderOptions,
} from "./uploads/endpoint-uploader.ts";
export { displayName, extensionOf, storageKey } from "./uploads/filename.ts";
export { formatBytes } from "./uploads/format-bytes.ts";
export { sha256Hex } from "./uploads/hash.ts";
export {
  createUploadManager,
  type EnqueueOptions,
  type UploadManager,
  type UploadManagerOptions,
} from "./uploads/manager.ts";
export { isDangerous, type Sniffed, sniff } from "./uploads/sniff.ts";
export { defaultTransport } from "./uploads/transport.ts";
export type {
  EnqueueResult,
  FileLike,
  KindLimit,
  RejectReason,
  SignedUpload,
  Transport,
  TransportRequest,
  UploadEvent,
  Uploader,
  UploadId,
  UploadKind,
  UploadMeta,
  UploadRecord,
  UploadStatus,
} from "./uploads/types.ts";
export {
  type BlockDiff,
  blockText,
  diffDocs,
  diffText,
  docHash,
  type TextOp,
} from "./versions/diff.ts";
export {
  createSaveQueue,
  flushOnPageHide,
  type SaveOutcome,
  type SaveQueue,
  type SaveQueueOptions,
  type SaveStatus,
} from "./versions/save-queue.ts";
export {
  createMemoryVersionStore,
  type DocVersion,
  type DocVersionMeta,
  restoreVersion,
  saveVersion,
  type VersionStore,
  type VersionTarget,
} from "./versions/store.ts";
