import { ApiError, createClient, verifyServer } from '../client';

const TOKEN = '0123456789abcdef0123456789abcdef';

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(responder: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return responder(url, init);
  }) as typeof fetch;
  return { fn, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function caught(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected an ApiError');
}

describe('createClient', () => {
  it('sends the raw token, JSON body and query, and no Origin', async () => {
    const f = fakeFetch(() => json({ sessions: [] }));
    const client = createClient({ baseUrl: 'ow.example.com:8765', token: TOKEN, fetch: f.fn });
    await client.post('/v1/things', { a: 1 }, { query: { x: 'y z', skip: undefined, n: 2 } });

    const { url, init } = f.calls[0];
    expect(url).toBe('http://ow.example.com:8765/v1/things?x=y+z&n=2');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-OpenWorker-Token']).toBe(TOKEN);
    expect(headers['Content-Type']).toBe('application/json');
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('origin');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"a":1}');
  });

  it('applies the machine prefix to HTTP and WebSocket bases', () => {
    const client = createClient({
      baseUrl: 'https://hub.example',
      token: TOKEN,
      fetch: fakeFetch(() => json({})).fn,
    });
    expect(client.engineBase()).toBe('https://hub.example');
    expect(client.engineBase('m 1')).toBe('https://hub.example/v1/machines/m%201/p');
    expect(client.wsBase('m1')).toBe('wss://hub.example/v1/machines/m1/p');
    expect(() => client.engineBase('cloud:abc')).toThrow(ApiError);
  });

  it('routes a call through the machine proxy', async () => {
    const f = fakeFetch(() => json({ ok: true }));
    const client = createClient({ baseUrl: 'https://hub.example', token: TOKEN, fetch: f.fn });
    await client.get('/v1/sessions', { machineId: 'box' });
    expect(f.calls[0].url).toBe('https://hub.example/v1/machines/box/p/v1/sessions');
  });

  it('turns {ok:false} on HTTP 200 into a failure', async () => {
    const client = createClient({
      baseUrl: 'https://a.example',
      token: TOKEN,
      fetch: fakeFetch(() => json({ ok: false, error: 'name taken' })).fn,
    });
    const err = await caught(client.post('/v1/x', {}));
    expect(err.kind).toBe('failure');
    expect(err.serverMessage).toBe('name taken');
  });

  it('emits unauthorized for its own 401 but not for a proxied machine', async () => {
    const onUnauthorized = jest.fn();
    const client = createClient({
      baseUrl: 'https://a.example',
      token: TOKEN,
      onUnauthorized,
      fetch: fakeFetch(() => json({ error: 'missing or invalid OpenWorker sidecar token' }, 401))
        .fn,
    });
    expect((await caught(client.get('/v1/sessions'))).kind).toBe('unauthorized');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    await caught(client.get('/v1/sessions', { machineId: 'box' }));
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('maps status codes to error kinds', async () => {
    const cases: [number, string, string | undefined][] = [
      [403, 'forbidden', undefined],
      [404, 'not_found', undefined],
      [503, 'machine_offline', 'box'],
      [503, 'server', undefined],
      [504, 'timeout', 'box'],
      [422, 'http', undefined],
      [500, 'server', undefined],
    ];
    for (const [status, kind, machineId] of cases) {
      const client = createClient({
        baseUrl: 'https://a.example',
        token: TOKEN,
        fetch: fakeFetch(() => json({ detail: 'nope' }, status)).fn,
      });
      const err = await caught(client.get('/v1/x', { machineId }));
      expect([status, err.kind]).toEqual([status, kind]);
      expect(err.serverMessage).toBe('nope');
    }
  });

  it('reports network failures and timeouts', async () => {
    const down = createClient({
      baseUrl: 'https://a.example',
      token: TOKEN,
      fetch: fakeFetch(() => {
        throw new TypeError('Network request failed');
      }).fn,
    });
    expect((await caught(down.get('/v1/x'))).kind).toBe('network');

    const slow = createClient({
      baseUrl: 'https://a.example',
      token: TOKEN,
      timeoutMs: 20,
      fetch: ((_: RequestInfo | URL, init: RequestInit = {}) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })) as typeof fetch,
    });
    expect((await caught(slow.get('/v1/x'))).kind).toBe('timeout');
  });

  it('never puts the token in errors or console output', async () => {
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => {}),
    );
    const client = createClient({
      baseUrl: 'https://a.example',
      token: TOKEN,
      fetch: fakeFetch(() => json({ error: 'bad' }, 500)).fn,
    });
    const err = await caught(client.get('/v1/x'));
    expect(JSON.stringify({ ...err, message: err.message, stack: err.stack })).not.toContain(TOKEN);
    for (const spy of spies) {
      for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain(TOKEN);
      spy.mockRestore();
    }
  });
});

describe('verifyServer', () => {
  const server = (sessionsStatus: number, health: unknown = { status: 'ok' }) =>
    fakeFetch((url) =>
      url.endsWith('/v1/health') ? json(health) : json({ sessions: [] }, sessionsStatus),
    ).fn;

  it('accepts a working server and token', async () => {
    const client = createClient({ baseUrl: 'https://a.example', token: TOKEN, fetch: server(200) });
    expect(await verifyServer(client)).toEqual({ ok: true });
  });

  it('tells a bad token from an unreachable server', async () => {
    const bad = createClient({ baseUrl: 'https://a.example', token: TOKEN, fetch: server(401) });
    expect(await verifyServer(bad)).toMatchObject({ ok: false, reason: 'bad_token' });

    const notOw = createClient({
      baseUrl: 'https://a.example',
      token: TOKEN,
      fetch: server(200, '<html>'),
    });
    expect(await verifyServer(notOw)).toMatchObject({ ok: false, reason: 'not_openworker' });

    const down = createClient({
      baseUrl: 'https://a.example',
      token: TOKEN,
      fetch: fakeFetch(() => {
        throw new TypeError('Network request failed');
      }).fn,
    });
    expect(await verifyServer(down)).toMatchObject({ ok: false, reason: 'unreachable' });
  });
});
