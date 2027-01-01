/** The text of a file's bytes and how it was obtained (EC-LSS-29). */
export interface DecodedText {
  readonly text: string;
  /** Encoding that was detected (a byte-order mark) or recognized from the bytes. */
  readonly encoding: "utf-8" | "utf-16le" | "utf-16be" | "windows-1256" | "windows-1252";
  /** The input was not plain UTF-8 (UTF-16, a Windows code page, or UTF-8 with a BOM that was removed): hosts may want to tell the user. */
  readonly transcoded: boolean;
}

/** Arabic words are rows of high bytes; in Western ones an accented letter stands between plain ones. */
function codePage(bytes: Uint8Array): "windows-1256" | "windows-1252" {
  let high = 0;
  let beside = 0;
  bytes.forEach((byte, i) => {
    if (byte < 0xc0) return;
    high++;
    if ((bytes[i - 1] ?? 0) >= 0xc0 || (bytes[i + 1] ?? 0) >= 0xc0) beside++;
  });
  return beside * 2 > high ? "windows-1256" : "windows-1252";
}

/**
 * Decode the bytes of a text file (JSON, HTML, Markdown): a UTF-8 BOM is removed, UTF-16 (LE/BE, by BOM) is decoded,
 * UTF-8 is read as it is. Bytes that are not UTF-8 are what Excel and old programs write on Windows: Arabic
 * (Windows-1256) or a Western language (Windows-1252). Line endings are left alone (the loader keeps them).
 *
 * @example
 * const { text } = decodeText(new Uint8Array(await file.arrayBuffer()));
 * @since 0.1.0
 */
export function decodeText(bytes: Uint8Array): DecodedText {
  const Decoder = (
    globalThis as {
      TextDecoder?: new (
        label: string,
        options?: { fatal: boolean },
      ) => { decode(b: Uint8Array): string };
    }
  ).TextDecoder; // as-ok: capability probe (core never names DOM globals)
  if (!Decoder) throw new Error("TextDecoder is not available in this runtime.");
  const [a, b, c] = bytes;
  if (a === 0xff && b === 0xfe)
    return {
      text: new Decoder("utf-16le").decode(bytes.subarray(2)),
      encoding: "utf-16le",
      transcoded: true,
    };
  if (a === 0xfe && b === 0xff)
    return {
      text: new Decoder("utf-16be").decode(bytes.subarray(2)),
      encoding: "utf-16be",
      transcoded: true,
    };
  const bom = a === 0xef && b === 0xbb && c === 0xbf;
  const own = bom ? bytes.subarray(3) : bytes;
  try {
    const text = new Decoder("utf-8", { fatal: true }).decode(own);
    return { text, encoding: "utf-8", transcoded: bom };
  } catch {
    const encoding = codePage(own);
    return { text: new Decoder(encoding).decode(own), encoding, transcoded: true };
  }
}
