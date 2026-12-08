import { createClient } from '../client';
import { userMessage } from '../frames';
import {
  NATIVE_WS_ORIGIN,
  SessionSocket,
  WS_CLOSE_SESSION_REFUSED,
  type ResyncSnapshot,
  type SocketLike,
  type SocketStatus,
} from '../session-socket';

const TOKEN = '0123456789abcdef0123456789abcdef';

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  closedWith: number | undefined;
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  constructor(
    readonly url: string,
    readonly protocols: string[],
    readonly headers: Record<string, string>,
  ) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close(code?: number) {
    this.closedWith = code;
    this.readyState = 3;
  }
  // test helpers
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const last = () => FakeSocket.all[FakeSocket.all.length - 1];

function setup(opts: { sessionsStatus?: number; machineId?: string } = {}) {
  const requests: string[] = [];
  const fetchFn = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requests.push(url);
    const body = url.includes('/messages')
      ? { messages: [{ role: 'user', content: 'hi' }] }
      : url.includes('/v1/inbox')
        ? { items: [] }
        : { sessions: [] };
    const status = url.endsWith('/v1/sessions') ? (opts.sessionsStatus ?? 200) : 200;
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  const client = createClient({ baseUrl: 'https://ow.example.com', token: TOKEN, fetch: fetchFn });
  const statuses: SocketStatus[] = [];
  const snapshots: ResyncSnapshot[] = [];
  const frames: string[] = [];
  const socket = new SessionSocket({
    client,
    sessionId: 's1',
    machineId: opts.machineId,
    workspace: '/srv/work',
    agent: 'code',
    createSocket: (url, protocols, headers) => new FakeSocket(url, protocols, headers),
    handlers: {
      onStatus: (s) => statuses.push(s),
      onResynced: (s) => snapshots.push(s),
      onFrame: (f) => frames.push(f.type),
    },
  });
  return { socket, statuses, snapshots, frames, requests };
}

const flushPromises = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(() => {
  FakeSocket.all = [];
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('SessionSocket', () => {
  it('connects with the token subprotocol, the loopback Origin and session params', () => {
    const { socket } = setup();
    socket.connect();
    const ws = last();
    expect(ws.url).toBe('wss://ow.example.com/ws/session/s1?workspace=%2Fsrv%2Fwork&agent=code');
    expect(ws.protocols).toEqual(['openworker', TOKEN]);
    expect(ws.headers).toEqual({ origin: NATIVE_WS_ORIGIN });
  });

  it('uses the machine proxy path', () => {
    const { socket } = setup({ machineId: 'box' });
    socket.connect();
    expect(last().url.startsWith('wss://ow.example.com/v1/machines/box/p/ws/session/s1')).toBe(
      true,
    );
  });

  it('queues frames until open, then flushes them', () => {
    const { socket } = setup();
    socket.connect();
    expect(socket.send(userMessage('one'))).toBe('queued');
    last().open();
    expect(last().sent).toEqual(['{"type":"user_message","text":"one"}']);
    expect(socket.send(userMessage('two'))).toBe('sent');
  });

  it('resyncs messages and the session inbox after ready', async () => {
    const { socket, snapshots, requests, frames } = setup();
    socket.connect();
    last().open();
    last().receive({ type: 'ready', data: { running: true, model: 'm' } });
    await flushPromises();
    expect(frames).toEqual(['ready']);
    expect(requests).toEqual(
      expect.arrayContaining([
        'https://ow.example.com/v1/sessions/s1/messages',
        'https://ow.example.com/v1/inbox?session_id=s1',
      ]),
    );
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({ running: true, initial: true, inbox: [] });
    expect(snapshots[0].messages).toHaveLength(1);
  });

  it('reconnects with backoff and resyncs again', async () => {
    const { socket, snapshots, statuses } = setup();
    socket.connect();
    last().open();
    last().receive({ type: 'ready', data: {} });
    await flushPromises();

    last().drop();
    expect(statuses[statuses.length - 1]).toBe('reconnecting');
    expect(FakeSocket.all).toHaveLength(1);
    jest.advanceTimersByTime(999);
    expect(FakeSocket.all).toHaveLength(1);
    jest.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);

    last().drop(); // fails again before opening: next delay is 2 s
    jest.advanceTimersByTime(1999);
    expect(FakeSocket.all).toHaveLength(2);
    jest.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(3);

    last().open();
    last().receive({ type: 'ready', data: {} });
    await flushPromises();
    expect(snapshots.map((s) => s.initial)).toEqual([true, false]);
  });

  it('treats 4403 as final', () => {
    const { socket, statuses } = setup();
    socket.connect();
    last().open();
    last().drop(WS_CLOSE_SESSION_REFUSED);
    jest.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(socket.getStatus()).toBe('refused');
    expect(statuses).toContain('refused');
    expect(() => socket.send(userMessage('x'))).toThrow();
  });

  it('stops when repeated handshake failures turn out to be a bad token', async () => {
    const { socket } = setup({ sessionsStatus: 401 });
    socket.connect();
    last().drop(1008);
    jest.advanceTimersByTime(1000);
    last().drop(1008);
    jest.advanceTimersByTime(2000);
    last().drop(1008);
    await flushPromises();
    expect(socket.getStatus()).toBe('token_rejected');
    jest.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(3);
  });

  it('keeps retrying handshake failures when the token is fine', async () => {
    const { socket } = setup({ sessionsStatus: 200 });
    socket.connect();
    for (const wait of [1000, 2000, 4000]) {
      last().drop(1006);
      await flushPromises();
      jest.advanceTimersByTime(wait);
    }
    // Never opened yet, so it is still "connecting" (not "reconnecting").
    expect(socket.getStatus()).toBe('connecting');
    expect(FakeSocket.all).toHaveLength(4);
  });

  it('pauses in the background and resumes with a resync', async () => {
    const { socket, snapshots } = setup();
    socket.connect();
    last().open();
    last().receive({ type: 'ready', data: {} });
    await flushPromises();

    socket.pause();
    expect(last().closedWith).toBe(1000);
    expect(socket.getStatus()).toBe('paused');
    expect(socket.send(userMessage('later'))).toBe('queued');
    jest.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);

    socket.resume();
    expect(FakeSocket.all).toHaveLength(2);
    last().open();
    expect(last().sent).toEqual(['{"type":"user_message","text":"later"}']);
    last().receive({ type: 'ready', data: {} });
    await flushPromises();
    expect(snapshots).toHaveLength(2);
  });

  it('stays under the inbound frame rate limit', () => {
    const { socket } = setup();
    socket.connect();
    last().open();
    for (let i = 0; i < 40; i++) socket.send({ type: 'interrupt' });
    expect(last().sent).toHaveLength(28);
    expect(socket.queued).toBe(12);
    jest.advanceTimersByTime(10_100);
    expect(last().sent).toHaveLength(40);
  });

  it('refuses a token that cannot be a subprotocol', () => {
    const client = createClient({
      baseUrl: 'https://a.example',
      token: 'has"quote',
      fetch: jest.fn(),
    });
    const socket = new SessionSocket({
      client,
      sessionId: 's1',
      createSocket: (u, p, h) => new FakeSocket(u, p, h),
    });
    socket.connect();
    expect(socket.getStatus()).toBe('token_rejected');
    expect(FakeSocket.all).toHaveLength(0);
  });

  it('ignores malformed frames', () => {
    const { socket, frames } = setup();
    socket.connect();
    last().open();
    last().onmessage?.({ data: 'not json' });
    last().receive({ nope: 1 });
    last().receive({ type: 'assistant_delta', data: { text: 'hi' } });
    expect(frames).toEqual(['assistant_delta']);
  });

  it('does not retry when the server explains a failure before ready', () => {
    const { socket, statuses } = setup();
    socket.connect();
    last().open();
    last().receive({
      type: 'error',
      data: { error: 'no valid workspace — choose a project folder first' },
    });
    last().drop(1000);
    jest.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(socket.getStatus()).toBe('failed');
    expect(socket.lastError).toMatch(/no valid workspace/);
    expect(statuses[statuses.length - 1]).toBe('failed');

    socket.connect(); // an explicit retry is allowed
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('still reconnects after an error frame during a live session', () => {
    const { socket } = setup();
    socket.connect();
    last().open();
    last().receive({ type: 'ready', data: {} });
    last().receive({ type: 'error', data: { error: 'provider down' } });
    last().drop(1006);
    jest.advanceTimersByTime(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });
});
