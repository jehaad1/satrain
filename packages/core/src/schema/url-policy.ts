/** Options for {@link isAllowedUrl}. */
export interface UrlPolicy {
  /** Allowed schemes without the colon (default: http, https, mailto, tel). */
  readonly schemes?: readonly string[];
  /** Allow scheme-less URLs such as `/path`, `#anchor`, `?q`, `../x` (default true). */
  readonly allowRelative?: boolean;
  /** Also allow `data:image/(png|jpeg|gif|webp|avif);base64,…` (images only; never SVG). */
  readonly allowDataImages?: boolean;
  /** Also allow sound, video and files to save as `data:` (`audio/*`, `video/*`, `application/octet-stream`; never a page). */
  readonly allowDataFiles?: boolean;
}

const DEFAULT_SCHEMES: readonly string[] = ["http", "https", "mailto", "tel"];
const DATA_FILE =
  /^data:(?:(?:audio|video)\/[a-z0-9.+-]+|application\/octet-stream);base64,[a-z0-9+/=\s]*$/i;
const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]*$/i;

/** Strip characters browsers ignore inside a URL scheme (`java\tscript:` bypass). */
export function normalizeForScheme(url: string): string {
  let out = "";
  for (const ch of url) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0xad || code === 0x200b)
      continue;
    out += ch;
  }
  return out;
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  colon: ":",
  tab: "\t",
  newline: "\n",
  sol: "/",
};

/**
 * Decode the character references an HTML parser would resolve inside an attribute (`&#x09;`, `&#58;`, `&colon;`):
 * a URL that only becomes `javascript:` after this step is an obfuscation attempt (EC-LNK-02).
 */
export function decodeCharacterReferences(url: string): string {
  return url.replace(
    /&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,8}));?/gi,
    (whole, hex, dec, name) => {
      const code = hex ? Number.parseInt(hex, 16) : dec ? Number(dec) : null;
      if (code !== null) return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      return NAMED_ENTITIES[String(name).toLowerCase()] ?? whole;
    },
  );
}

/**
 * True when `url` is safe to store in `href`/`src` attributes under the policy.
 * @example
 * ```tsx
 * import { isAllowedUrl } from "@satrain/core";
 *
 * isAllowedUrl("https://example.com"); // true
 * ```
 */
export function isAllowedUrl(url: string, policy: UrlPolicy = {}): boolean {
  return isAllowed(url, policy, 4);
}

/** `layers`: how many times references may stand for references (`&#38;#38;…`) before it is no address (EC-SEC-15). */
function isAllowed(url: string, policy: UrlPolicy, layers: number): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (trimmed === "") return false;
  // First: these can be megabytes, and the whole of one has to match, so nothing can hide in it.
  if (/^data:/i.test(trimmed))
    return (
      (policy.allowDataImages === true && DATA_IMAGE.test(trimmed)) ||
      (policy.allowDataFiles === true && DATA_FILE.test(trimmed))
    );
  // Defense in depth: the value must also be safe after character references are resolved.
  const decoded = decodeCharacterReferences(trimmed);
  if (decoded !== trimmed && (layers === 0 || !isAllowed(decoded, policy, layers - 1)))
    return false;
  const norm = normalizeForScheme(trimmed);
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(norm);
  if (!match) {
    // A scheme-less URL whose first segment contains ":" is ambiguous (entity/char smuggling): refuse it.
    const firstSegment = norm.split(/[/?#]/, 1)[0] ?? "";
    return policy.allowRelative !== false && !/^[\\/]{2}/.test(norm) && !firstSegment.includes(":");
  }
  const scheme = (match[1] ?? "").toLowerCase();
  if (scheme === "data") return false; // written to look like something else
  return (policy.schemes ?? DEFAULT_SCHEMES).includes(scheme);
}

/** The attributes a browser follows or loads. */
const URL_ATTRS = /^(?:(?:xlink:)?href|src|poster|(?:form)?action|data)$/;

/**
 * Would this attribute run code? The last check before HTML is written, for blocks whose author did not check the
 * address: only script-carrying schemes are refused, a host's own `myapp:` is fine.
 */
export function isActiveUrl(attribute: string, value: string): boolean {
  if (
    !URL_ATTRS.test(attribute) ||
    /^(?:https?:|[/#?.]|data:(?:image\/|application\/octet-stream;))/i.test(value)
  )
    return false;
  return /^(?:javascript:|vbscript:|data:(?!(?:image|audio|video)\/))/i.test(
    normalizeForScheme(value),
  );
}

/**
 * Return `url` when allowed, otherwise `null` (the sanitizer used by attribute parsers).
 * @example
 * ```tsx
 * import { sanitizeUrl } from "@satrain/core";
 *
 * sanitizeUrl("javascript:alert(1)"); // null
 * ```
 */
export function sanitizeUrl(url: unknown, policy: UrlPolicy = {}): string | null {
  return typeof url === "string" && isAllowedUrl(url, policy) ? url.trim() : null;
}
