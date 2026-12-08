import { createClient, type OpenWorkerClient } from '@openworker-mobile/protocol';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { ServerRecord } from './server-store';
import { seedDevServer } from './dev-seed';
import { mayAttachToken } from './token-policy';
import { serverStore } from './storage';
import { useServers } from './use-servers';

export type ActiveServerState =
  | { status: 'loading' }
  | { status: 'none' }
  | {
      status: 'ready';
      server: ServerRecord;
      client: OpenWorkerClient;
      /** True after the server answered 401: the saved token no longer works. */
      signedOut: boolean;
      clearSignedOut(): void;
    };

const Ctx = createContext<ActiveServerState>({ status: 'loading' });

/**
 * Holds the client for the active server. Switching servers builds a new client (and
 * therefore drops every per-server cache keyed on it).
 */
export function ActiveServerProvider({ children }: { children: ReactNode }) {
  const { servers, activeId, loaded } = useServers();
  const server = servers.find((s) => s.id === activeId) ?? null;
  const [token, setToken] = useState<{ id: string; value: string | null } | null>(null);
  const [signedOut, setSignedOut] = useState<string | null>(null);

  useEffect(() => {
    seedDevServer().catch(() => {});
  }, []);

  // Re-read the token whenever the record changes (an edit resets it), but keep the same
  // state object when nothing changed so the client, and its caches, survive.
  useEffect(() => {
    let alive = true;
    if (!server) return;
    const id = server.id;
    const allowed = mayAttachToken(server);
    const apply = (value: string | null) => {
      if (!alive) return;
      setToken((prev) => (prev && prev.id === id && prev.value === value ? prev : { id, value }));
    };
    // Without consent for public http the token stays in the Keychain: the app shows the
    // signed-out gate, whose "Update token" path asks for consent again.
    if (!allowed) apply(null);
    else serverStore.getToken(id).then(apply, () => apply(null));
    return () => {
      alive = false;
    };
  }, [server]);

  const serverId = server?.id;
  const serverUrl = server?.url;
  const client = useMemo(() => {
    if (!serverId || !serverUrl || !token || token.id !== serverId || !token.value) return null;
    return createClient({
      baseUrl: serverUrl,
      token: token.value,
      // Setting the same id again is a no-op, so a burst of 401s raises the gate once.
      onUnauthorized: () => setSignedOut(serverId),
    });
  }, [serverId, serverUrl, token]);

  const value = useMemo<ActiveServerState>(() => {
    if (!loaded) return { status: 'loading' };
    if (!server) return { status: 'none' };
    if (!client) {
      // The token is still being read, or the Keychain lost it: treat a missing token as signed out.
      if (token?.id === server.id && !token.value) {
        return {
          status: 'ready',
          server,
          client: createClient({ baseUrl: server.url, token: '' }),
          signedOut: true,
          clearSignedOut: () => setSignedOut(null),
        };
      }
      return { status: 'loading' };
    }
    return {
      status: 'ready',
      server,
      client,
      signedOut: signedOut === server.id,
      clearSignedOut: () => setSignedOut(null),
    };
  }, [loaded, server, client, token, signedOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useActiveServer(): ActiveServerState {
  return useContext(Ctx);
}

/** The active client. Only for screens that are shown when a server is active. */
export function useClient(): OpenWorkerClient | null {
  const s = useActiveServer();
  return s.status === 'ready' ? s.client : null;
}
