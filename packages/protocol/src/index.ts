/**
 * Typed client for an unmodified OpenWorker server.
 *
 * The REST client, the session WebSocket and the frame types are added by
 * P-T02, P-T03 and P-T04. This module currently exposes the URL helpers they
 * share, so the app and tests can depend on the package from day one.
 */
export { normalizeServerUrl, wsUrlFromHttp } from './url';
