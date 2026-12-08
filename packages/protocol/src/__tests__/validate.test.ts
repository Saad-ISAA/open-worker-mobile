import type { SocketLike } from '../session-socket';
import { validateServer, type ValidationStep } from '../validate';

const TOKEN = 'a'.repeat(64);

type Routes = Record<string, (headers: Record<string, string>) => Response>;

function server(routes: Routes) {
  const seen: { path: string; token?: string }[] = [];
  const fn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const headers = (init.headers ?? {}) as Record<string, string>;
    seen.push({ path: url.pathname, token: headers['X-OpenWorker-Token'] || undefined });
    const route = routes[url.pathname];
    return route ? route(headers) : new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { fn, seen };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function healthy(overrides: Partial<Routes> = {}): Routes {
  return {
    '/v1/health': (h) =>
      json(
        h['X-OpenWorker-Token'] === TOKEN
          ? { status: 'ok', model: 'm1', default_workspace: null }
          : { status: 'ok' },
      ),
    '/v1/capabilities': (h) =>
      h['X-OpenWorker-Token'] === TOKEN ? json({ mode: 'desktop' }) : json({}, 401),
    '/v1/settings': (h) =>
      h['X-OpenWorker-Token'] === TOKEN ? json({ any_model_ready: false }) : json({}, 401),
    ...overrides,
  };
}

function socket(opens: boolean) {
  const urls: string[] = [];
  const factory = (url: string): SocketLike => {
    urls.push(url);
    const ws: SocketLike = {
      readyState: 0,
      send() {},
      close() {},
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    setTimeout(() => (opens ? ws.onopen?.({}) : ws.onclose?.({ code: 1006 })), 0);
    return ws;
  };
  return { factory, urls };
}

const statuses = (steps: ValidationStep[]) =>
  Object.fromEntries(steps.map((s) => [s.id, s.status]));

describe('validateServer', () => {
  it('passes every step and never sends the token to the first health check', async () => {
    const s = server(healthy());
    const ws = socket(true);
    const progress: ValidationStep[][] = [];
    const r = await validateServer('192.168.1.10:8765', TOKEN, {
      fetch: s.fn,
      createSocket: ws.factory,
      onStep: (st) => progress.push(st),
    });
    expect(r).toMatchObject({
      ok: true,
      url: 'http://192.168.1.10:8765',
      risk: 'private_network',
      model: 'm1',
      anyModelReady: false,
      liveUpdates: true,
    });
    expect(statuses(r.steps)).toEqual({
      reach: 'ok',
      token: 'ok',
      kind: 'ok',
      settings: 'ok',
      live: 'ok',
    });
    expect(s.seen[0]).toEqual({ path: '/v1/health', token: undefined });
    expect(ws.urls).toEqual(['ws://192.168.1.10:8765/ws/events']);
    expect(progress.length).toBeGreaterThan(5);
  });

  it('says the token is wrong when health leaves out the model', async () => {
    const r = await validateServer('https://ow.example.com', 'wrong', {
      fetch: server(healthy()).fn,
    });
    expect(r.ok).toBe(false);
    expect(r.failure).toBe('bad_token');
    expect(statuses(r.steps)).toMatchObject({
      reach: 'ok',
      token: 'fail',
      kind: 'skipped',
      live: 'skipped',
    });
  });

  it('reports an unreachable server', async () => {
    const down = (async () => {
      throw new TypeError('Network request failed');
    }) as typeof fetch;
    const r = await validateServer('http://10.0.0.9:8765', TOKEN, { fetch: down });
    expect(r.failure).toBe('unreachable');
  });

  it('reports something that is not OpenWorker', async () => {
    const r = await validateServer('https://example.com', TOKEN, {
      fetch: server({ '/v1/health': () => new Response('<html>', { status: 200 }) }).fn,
    });
    expect(r.failure).toBe('not_openworker');
  });

  it('refuses the hosted cloud service', async () => {
    const r = await validateServer('https://cloud.example.com', TOKEN, {
      fetch: server(healthy({ '/v1/capabilities': () => json({ mode: 'cloud' }) })).fn,
    });
    expect(r.failure).toBe('cloud');
  });

  it('treats a missing capabilities route as a standalone server', async () => {
    const r = await validateServer('https://old.example.com', TOKEN, {
      fetch: server(healthy({ '/v1/capabilities': () => json({}, 404) })).fn,
    });
    expect(r.ok).toBe(true);
  });

  it('never sends the token over public http without permission', async () => {
    const s = server(healthy());
    const r = await validateServer('http://ow.example.com', TOKEN, { fetch: s.fn });
    expect(r.failure).toBe('insecure_transport');
    expect(s.seen.every((c) => c.token === undefined)).toBe(true);
  });

  it('saves with a warning when live updates cannot connect', async () => {
    const r = await validateServer('http://ow.example.com', TOKEN, {
      allowInsecure: true,
      fetch: server(healthy()).fn,
      createSocket: socket(false).factory,
    });
    expect(r).toMatchObject({ ok: true, liveUpdates: false, risk: 'cleartext_public' });
    expect(statuses(r.steps).live).toBe('warn');
  });
});
