import { transportRisk } from '@openworker-mobile/protocol';

import type { ServerRecord } from './server-store';

/**
 * Whether the app may attach the access token to requests for this server: always over
 * https or a private network, and over public http only with the person's recorded consent.
 */
export function mayAttachToken(server: Pick<ServerRecord, 'url' | 'allowInsecure'>): boolean {
  try {
    return transportRisk(server.url) !== 'cleartext_public' || server.allowInsecure === true;
  } catch {
    return false;
  }
}
