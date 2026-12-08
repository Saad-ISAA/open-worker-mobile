/**
 * @jest-environment node
 */
/// <reference types="node" />
// Runs against a real OpenWorker server only when one is configured (see client.live.test.ts).
// Uses the `ws` package, which, like React Native's WebSocket, lets the caller set Origin.
import { readFileSync } from 'fs';
import { request as httpRequest } from 'http';
import { homedir } from 'os';
import WebSocket from 'ws';

import { createClient } from '../client';
import { validateServer } from '../validate';
import {
  NATIVE_WS_ORIGIN,
  SessionSocket,
  type ResyncSnapshot,
  type SocketLike,
} from '../session-socket';

const url = process.env.OW_LIVE_URL;
const tokenFile = process.env.OW_LIVE_TOKEN_FILE?.replace(/^~/, homedir());
const live = url && tokenFile ? describe : describe.skip;

const nodeFetch = ((input: RequestInfo | URL, init: RequestInit = {}) =>
  new Promise<Response>((resolve, reject) => {
    const req = httpRequest(
      new URL(String(input)),
      { method: init.method ?? 'GET', headers: init.headers as Record<string, string> },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({
            ok: (res.statusCode ?? 0) < 300,
            status: res.statusCode ?? 0,
            text: async () => Buffer.concat(chunks).toString('utf8'),
          } as Response),
        );
      },
    );
    req.on('error', reject);
    if (typeof init.body === 'string') req.write(init.body);
    req.end();
  })) as typeof fetch;

function handshake(target: string, protocols: string[], origin: string) {
  return new Promise<{ opened: boolean; code?: number }>((resolve) => {
    const ws = new WebSocket(target, protocols, { headers: { origin } });
    ws.on('open', () => {
      ws.close();
      resolve({ opened: true });
    });
    ws.on('unexpected-response', (_req, res) => resolve({ opened: false, code: res.statusCode }));
    ws.on('close', (code) => resolve({ opened: false, code }));
    ws.on('error', () => {});
  });
}

live('live session socket', () => {
  const token = tokenFile ? readFileSync(tokenFile, 'utf8').trim() : '';
  const client = url ? createClient({ baseUrl: url, token, fetch: nodeFetch }) : (null as never);

  it('the server refuses the URL-derived Origin React Native would send by default', async () => {
    const res = await handshake(
      `${client.wsBase()}/ws/session/live-origin-probe`,
      ['openworker', token],
      url!,
    );
    if (/\/\/(localhost|127\.0\.0\.1)(:|$|\/)/.test(url!)) {
      expect(res.opened).toBe(true); // a loopback address is itself an allowed origin
    } else {
      expect(res.opened).toBe(false);
    }
  });

  it('opens with the native loopback Origin, gets ready and resyncs', async () => {
    const sessionId = `mobile-live-${Date.now().toString(36)}`;
    // A code session needs a folder: make a temporary one, like the desktop's "Temporary folder".
    const temp = await client.post<{ ok: boolean; path: string }>('/v1/workspaces/temp', {
      session_id: sessionId,
      git: false,
    });
    expect(temp.ok).toBe(true);
    const snapshot = await new Promise<ResyncSnapshot>((resolve, reject) => {
      const socket = new SessionSocket({
        client,
        sessionId,
        workspace: temp.path,
        createSocket: (u, p, h) => new WebSocket(u, p, { headers: h }) as unknown as SocketLike,
        handlers: {
          onResynced: (s) => {
            socket.close();
            resolve(s);
          },
          onResyncError: reject,
          onStatus: (s) => {
            if (s === 'refused' || s === 'token_rejected' || s === 'failed')
              reject(new Error(`${s}: ${socket.lastError ?? ''}`));
          },
        },
      });
      socket.connect();
      setTimeout(() => reject(new Error('timed out')), 20_000);
    });
    expect(snapshot.initial).toBe(true);
    expect(typeof snapshot.running).toBe('boolean');
    expect(Array.isArray(snapshot.messages)).toBe(true);
    expect(Array.isArray(snapshot.inbox)).toBe(true);
    expect(NATIVE_WS_ORIGIN).toBe('http://localhost');
    await client.delete(`/v1/sessions/${sessionId}`).catch(() => {});
  }, 30_000);

  it('reports a missing workspace instead of reconnecting forever', async () => {
    const status = await new Promise<string>((resolve) => {
      const socket = new SessionSocket({
        client,
        sessionId: `mobile-live-nows-${Date.now().toString(36)}`,
        createSocket: (u, p, h) => new WebSocket(u, p, { headers: h }) as unknown as SocketLike,
        handlers: {
          onStatus: (s) => {
            if (s === 'failed' || s === 'reconnecting') {
              socket.close();
              resolve(s);
            }
          },
        },
      });
      socket.connect();
    });
    expect(status).toBe('failed');
  }, 30_000);

  it('a wrong token never opens', async () => {
    const res = await handshake(
      `${client.wsBase()}/ws/session/x`,
      ['openworker', 'f'.repeat(32)],
      NATIVE_WS_ORIGIN,
    );
    expect(res.opened).toBe(false);
  });

  it('validateServer passes every step against the real server', async () => {
    const r = await validateServer(url!, token, {
      fetch: nodeFetch,
      createSocket: (u, p, h) => new WebSocket(u, p, { headers: h }) as unknown as SocketLike,
    });
    expect(r.steps.map((s) => s.status)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
    expect(r.ok).toBe(true);
    expect(typeof r.anyModelReady).toBe('boolean');
  }, 30_000);

  it('validateServer names a wrong token', async () => {
    const r = await validateServer(url!, 'f'.repeat(32), { fetch: nodeFetch });
    expect(r.failure).toBe('bad_token');
  });
});
