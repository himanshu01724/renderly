import { lookup } from 'node:dns/promises';
import ipaddr from 'ipaddr.js';

export interface NetworkPolicy {
  /** Development-only exceptions must be complete origins, never host suffixes. */
  allowedPrivateOrigins: ReadonlySet<string>;
}

export function publicAddress(address: string): boolean {
  try {
    const parsed = ipaddr.process(address);
    return parsed.range() === 'unicast';
  } catch {
    return false;
  }
}

export async function validateTarget(
  value: string,
  policy: NetworkPolicy,
  resolve: (hostname: string) => Promise<{ address: string }[]> = (hostname) => lookup(hostname, { all: true }),
): Promise<URL> {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Only HTTP(S) URLs without credentials are allowed');
  }
  if (url.hash || url.href.length > 4096) throw new Error('Invalid capture URL');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  if (policy.allowedPrivateOrigins.has(url.origin)) return url;
  if (!['80', '443'].includes(port)) throw new Error('Target port is not allowed');
  // Resolve every request and reject mixed public/private answers. The egress proxy
  // repeats this check and pins the chosen IP, closing the DNS rebinding race.
  const addresses = await resolve(hostname);
  if (addresses.length === 0 || addresses.some(({ address }) => !publicAddress(address))) {
    throw new Error('Private, reserved, or unresolved network targets are blocked');
  }
  return url;
}
