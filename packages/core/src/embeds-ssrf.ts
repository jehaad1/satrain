/**
 * Is this URL safe for a SERVER-side bookmark resolver to fetch? Rejects non-HTTP(S) schemes,
 * credentials, `localhost`, private/loopback/link-local/metadata IPv4 and IPv6 literals and numeric-obfuscated hosts.
 * This is the syntactic half of SSRF protection: a resolver MUST also re-check the address after DNS resolution and on
 * every redirect hop (a hostname can resolve to a private address): see "Bookmarks and other pages your server reads"
 * in `docs/guide/security.md`.
 * @example
 * ```tsx
 * import { isPublicFetchUrl } from "@satrain/core";
 *
 * isPublicFetchUrl("http://169.254.169.254/"); // false
 * ```
 */
export function isPublicFetchUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (
    host === "" ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  )
    return false;
  if (host.includes(":")) return isPublicIpv6(host);
  // The WHATWG parser already normalizes 0x7f.1, 2130706433, 017700000001 … to dotted decimal.
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (v4) return isPublicIpv4(v4.slice(1).map(Number));
  return /\.[a-z]{2,}$/.test(host); // a bare single-label name resolves via search domains: refuse
}

function isPublicIpv4([a = 0, b = 0]: readonly number[]): boolean {
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // link-local + cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast / reserved
  );
}

/** The URL parser has shortened the address already: no zeros in front, and IPv4 parts as two groups. */
function isPublicIpv6(host: string): boolean {
  // The internet is 2000::/3. Not in it: this machine, link-local, private networks, multicast, and every way to write an
  // IPv4 address (`::ffff:…`, `::…`, `64:ff9b::…`), of which only the first may be a public one.
  const mapped = /^::ffff:([0-9a-f]{1,4}):[0-9a-f]{1,4}$/.exec(host);
  if (mapped) {
    const hi = Number.parseInt(mapped[1] ?? "0", 16);
    return isPublicIpv4([hi >> 8, hi & 255]);
  }
  // 2001::/32 and 2002::/16 are tunnels to an IPv4 address that is inside of them.
  return /^[23][0-9a-f]{3}:/.test(host) && !/^(?:2002:|2001:(?::|0:))/.test(host);
}
