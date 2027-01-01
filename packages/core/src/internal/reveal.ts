/**
 * Transaction meta: "the position (a number, in the transaction's own document) must be visible". Features that
 * hide content (a closed toggle) open what they hide around it, as view state. Search, comment anchors and AI
 * actions set it instead of importing the hiding feature.
 */
export const REVEAL_META = "satrain:reveal";

/**
 * Transaction meta: "close what a reveal opened" (only what the user has not touched since, and never a container
 * the selection is inside). Set when a find session ends.
 */
export const REVEAL_RESTORE_META = "satrain:reveal-restore";
