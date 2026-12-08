import { createClient } from '@openworker-mobile/protocol';
import { useEffect, useState } from 'react';

import type { ServerRecord } from './server-store';
import { serverStore } from './storage';

/** green = token accepted, amber = reachable but token rejected, grey = unreachable or unknown. */
export type ProbeStatus = 'checking' | 'ok' | 'rejected' | 'unreachable';

/**
 * A cheap check for a server row: GET /v1/health with the token. Health never answers
 * 401; it leaves out `model` when the token is wrong.
 */
export function useProbe(server: ServerRecord): ProbeStatus {
  const [status, setStatus] = useState<ProbeStatus>('checking');
  const { id, url } = server;
  useEffect(() => {
    let alive = true;
    (async () => {
      const token = await serverStore.getToken(id).catch(() => null);
      if (!token) {
        if (alive) setStatus('rejected');
        return;
      }
      try {
        const client = createClient({ baseUrl: url, token, timeoutMs: 5000 });
        const h = await client.get<{ model?: unknown }>('/v1/health');
        if (!alive) return;
        if (h && 'model' in h) {
          setStatus('ok');
          serverStore.markOk(id).catch(() => {});
        } else {
          setStatus('rejected');
        }
      } catch {
        if (alive) setStatus('unreachable');
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, url]);
  return status;
}
