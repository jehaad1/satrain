import type { MeasureFile } from "@satrain/core";

/** Default `uploads.measure`: the size of an image in pixels, so its placeholder has the right shape; else `null`. */
export const measureFile: MeasureFile = async (file, ...rest) =>
  file.type.startsWith("image/")
    ? (await import("./measure-image.ts")).measureImage(file, ...rest)
    : null;
