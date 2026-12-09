/**
 * Normalise a user-entered server address to an http(s) origin with no trailing slash.
 * A bare host gets `http://`; paths, queries and fragments are dropped.
 */
export function normalizeServerUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new Error('Server address is empty');
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withScheme);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported scheme: ${url.protocol}`);
  }
  return `${url.protocol}//${url.host}`;
}

/** The WebSocket origin that matches an http(s) server origin. */
export function wsUrlFromHttp(httpOrigin: string): string {
  return httpOrigin.replace(/^http/i, 'ws');
}

export type TransportRisk =
  /** https: the token is encrypted in transit. */
  | 'secure'
  /**
   * http to a private, loopback, link-local, .local or Tailscale (100.64/10, *.ts.net) address:
   * stays on a local or encrypted network. Single-label names ("nas") are not trusted, because
   * a DNS search domain can resolve them to a public address.
   */
  | 'private_network'
  /** http to any other address: the token and all content cross the network unencrypted. */
  | 'cleartext_public';

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function privateIPv4(host: string): boolean {
  const m = IPV4.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    // 100.64.0.0/10: carrier-grade NAT, used by Tailscale (WireGuard-encrypted).
    (a === 100 && b >= 64 && b <= 127)
  );
}

function privateIPv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!h.includes(':')) return false;
  if (h === '::1') return true;
  // fc00::/7 unique local (Tailscale uses fd7a:115c:a1e0::/48), fe80::/10 link-local.
  return /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h);
}

/**
 * How exposed the access token is on the way to this server. The app allows plain http
 * (self-hosted servers often have no certificate) but warns when it would cross a public
 * network unencrypted.
 */
export function transportRisk(origin: string): TransportRisk {
  const url = new URL(normalizeServerUrl(origin));
  if (url.protocol === 'https:') return 'secure';
  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.ts.net') ||
    privateIPv4(host) ||
    privateIPv6(host)
  ) {
    return 'private_network';
  }
  return 'cleartext_public';
}

/** True for a Tailscale address: a *.ts.net name, 100.64.0.0/10, or fd7a:115c:a1e0::/48. */
export function isTailnet(origin: string): boolean {
  let host: string;
  try {
    host = new URL(normalizeServerUrl(origin)).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  if (host.endsWith('.ts.net')) return true;
  const m = IPV4.exec(host);
  if (m) return Number(m[1]) === 100 && Number(m[2]) >= 64 && Number(m[2]) <= 127;
  return host.startsWith('fd7a:115c:a1e0:');
}
