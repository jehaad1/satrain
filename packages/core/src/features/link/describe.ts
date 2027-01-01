/**
 * Describe the host of a link address for a popover: punycode decoded, and a `mixed-script` warning for hosts that mix
 * Latin with another alphabet (EC-LNK-03). The matcher is a lazy chunk.
 *
 * @example
 * await describeLinkHost("https://xn--bcher-kva.example/"); // { host: "xn--bcher-kva.example", unicode: "bücher.example", warning: null }
 * @since 0.1.0
 */
export async function describeLinkHost(href: string): Promise<import("./host.ts").LinkHost | null> {
  return (await import("./host.ts")).describeHost(href);
}
export type { LinkHost } from "./host.ts";
