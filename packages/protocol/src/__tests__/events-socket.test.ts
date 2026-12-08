import { EventsSocket, parseAppEvent } from '../events-socket';
import type { SocketLike } from '../session-socket';

class FakeSocket implements SocketLike {
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  closed = false;
  constructor(
    readonly url: string,
    readonly protocols: string[],
    readonly headers: Record<string, string>,
  ) {}
  send() {}
  close() {
    this.closed = true;
  }
}

function setup(token = 'tok') {
  const sockets: FakeSocket[] = [];
  const timers: (() => void)[] = [];
  const events: unknown[] = [];
  const socket = new EventsSocket({
    client: { token, wsBase: () => 'ws://h:8765' },
    createSocket: (u, p, h) => {
      const s = new FakeSocket(u, p, h);
      sockets.push(s);
      return s;
    },
    onEvent: (e) => events.push(e),
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => {},
  });
  return { socket, sockets, timers, events };
}

const started = JSON.stringify({
  type: 'automation_run_started',
  data: { task_id: 't1', task_title: 'Daily haiku', session_id: 's1', trigger: 'schedule' },
});

describe('parseAppEvent', () => {
  it('reads a run-started event', () => {
    expect(parseAppEvent(started)).toEqual({
      type: 'automation_run_started',
      data: { task_id: 't1', task_title: 'Daily haiku', session_id: 's1', trigger: 'schedule' },
    });
  });

  it('drops unknown, malformed or incomplete frames', () => {
    expect(parseAppEvent('{"type":"other","data":{}}')).toBeNull();
    expect(parseAppEvent('not json')).toBeNull();
    expect(parseAppEvent(JSON.stringify({ type: 'automation_run_started', data: {} }))).toBeNull();
    expect(parseAppEvent(42)).toBeNull();
  });
});

describe('EventsSocket', () => {
  it('connects to /ws/events with the token subprotocol and the native Origin', () => {
    const { socket, sockets } = setup();
    socket.start();
    expect(sockets[0].url).toBe('ws://h:8765/ws/events');
    expect(sockets[0].protocols).toEqual(['openworker', 'tok']);
    expect(sockets[0].headers.origin).toBe('http://localhost');
  });

  it('delivers parsed events', () => {
    const { socket, sockets, events } = setup();
    socket.start();
    sockets[0].onmessage?.({ data: started });
    sockets[0].onmessage?.({ data: 'junk' });
    expect(events).toHaveLength(1);
  });

  it('reconnects after a drop, but not after a policy close', () => {
    const { socket, sockets, timers } = setup();
    socket.start();
    sockets[0].onclose?.({ code: 1006 });
    timers.shift()?.();
    expect(sockets).toHaveLength(2);
    sockets[1].onclose?.({ code: 1008 });
    expect(timers).toHaveLength(0);
  });

  it('stops cleanly and never opens with an unusable token', () => {
    const a = setup();
    a.socket.start();
    a.socket.stop();
    expect(a.sockets[0].closed).toBe(true);
    const b = setup('has space');
    b.socket.start();
    expect(b.sockets).toHaveLength(0);
  });
});
