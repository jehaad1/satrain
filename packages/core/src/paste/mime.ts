/** MIME type of a Satrain-to-Satrain copy. */
export const SATRAIN_MIME: string = "application/x-satrain+json";

/** The wire format of {@link SATRAIN_MIME}. */
export interface SatrainClipboard {
  readonly format: "satrain-slice";
  readonly version: 1;
  /** Editor id the copy came from (cut → paste in the same editor keeps block ids: it is a move). */
  readonly source: string;
  readonly cut: boolean;
  readonly slice: unknown;
}
