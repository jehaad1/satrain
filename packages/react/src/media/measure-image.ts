import type { MeasureFile } from "@satrain/core";

/**
 * Reads the pixel size of an image with `createImageBitmap` (EXIF orientation applied, no
 * layout, no DOM insertion) so the placeholder reserves the right aspect ratio. Anything else (or any failure)
 * returns `null`: the upload proceeds without dimensions.
 */
export const measureImage: MeasureFile = async (file) => {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null; // SVG, HEIC on browsers without a decoder, corrupt files…
  }
};
