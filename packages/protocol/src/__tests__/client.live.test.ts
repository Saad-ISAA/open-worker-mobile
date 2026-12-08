/**
 * @jest-environment node
 */
/// <reference types="node" />
// Runs against a real OpenWorker server only when one is configured:
//   OW_LIVE_URL=http://127.0.0.1:8765 OW_LIVE_TOKEN_FILE=~/.config/openworker-dev/token npm test
// The token is read from a file so it never appears in the shell history or in output.
import { readFileSync } from 'fs';
import { request as httpRequest } from 'http';
import { request as httpsRequest } from 'https';
import { homedir } from 'os';

import { createClient, verifyServer } from '../client';

const url = process.env.OW_LIVE_URL;
const tokenFile = process.env.OW_LIVE_TOKEN_FILE?.replace(/^~/, homedir());
const live = url && tokenFile ? describe : describe.skip;

// The Expo jest runtime replaces the global fetch with a stub, so this test talks to the
// server through Node's own http module.
const nodeFetch = ((input: RequestInfo | URL, init: RequestInit = {}) =>
  new Promise<Response>((resolve, reject) => {
    const target = new URL(String(input));
    const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const req = send(
      target,
      { method: init.method ?? 'GET', headers: init.headers as Record<string, string> },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({
            ok: (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300,
            status: res.statusCode ?? 0,
            text: async () => Buffer.concat(chunks).toString('utf8'),
          } as Response),
        );
      },
    );
    req.on('error', reject);
    init.signal?.addEventListener('abort', () => req.destroy(new Error('aborted')));
    if (typeof init.body === 'string') req.write(init.body);
    req.end();
  })) as typeof fetch;

live('live server', () => {
  const token = tokenFile ? readFileSync(tokenFile, 'utf8').trim() : '';

  it('verifies the address and token', async () => {
    const client = createClient({ baseUrl: url!, token, fetch: nodeFetch });
    expect(await verifyServer(client)).toEqual({ ok: true });
  });

  it('lists sessions', async () => {
    const client = createClient({ baseUrl: url!, token, fetch: nodeFetch });
    const body = await client.get<{ sessions: unknown[] }>('/v1/sessions');
    expect(Array.isArray(body.sessions)).toBe(true);
  });

  it('rejects a wrong token', async () => {
    const onUnauthorized = jest.fn();
    const client = createClient({
      baseUrl: url!,
      token: 'f'.repeat(32),
      onUnauthorized,
      fetch: nodeFetch,
    });
    expect(await verifyServer(client)).toMatchObject({ ok: false, reason: 'bad_token' });
    expect(onUnauthorized).toHaveBeenCalled();
  });
});
