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
