// The app-wide event stream, /ws/events: read-only pushes that are not tied to a session.
// The server sends `automation_run_started` when a scheduled run begins (the desktop's
// toast). Inbound frames are ignored by the server, so this socket only listens.

import type { OpenWorkerClient } from './client';
import { NATIVE_WS_ORIGIN, type SocketFactory, type SocketLike } from './session-socket';

export interface AutomationRunStarted {
  type: 'automation_run_started';
  data: {
    task_id: string;
    task_title: string;
    session_id: string;
    workspace?: string;
    agent?: string;
    trigger?: string;
  };
}

export type AppEvent = AutomationRunStarted;

/** Reads one frame; anything unknown or malformed is dropped. */
export function parseAppEvent(raw: unknown): AppEvent | null {
  if (typeof raw !== 'string') return null;
  let msg: unknown;
  try {
    msg = JSON.parse(raw);
  } catch {
    return null;
  }
  const m = msg as { type?: unknown; data?: Record<string, unknown> };
  if (m?.type !== 'automation_run_started' || !m.data) return null;
  const d = m.data;
  if (typeof d.task_id !== 'string' || typeof d.session_id !== 'string') return null;
  return {
    type: 'automation_run_started',
    data: {
      task_id: d.task_id,
      task_title: typeof d.task_title === 'string' ? d.task_title : 'An automation',
      session_id: d.session_id,
      ...(typeof d.workspace === 'string' ? { workspace: d.workspace } : {}),
      ...(typeof d.agent === 'string' ? { agent: d.agent } : {}),
      ...(typeof d.trigger === 'string' ? { trigger: d.trigger } : {}),
    },
  };
}

const TOKEN_SAFE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
/** Policy close (bad token or Origin): retrying cannot help. */
const CLOSE_POLICY = 1008;

export interface EventsSocketOptions {
  client: Pick<OpenWorkerClient, 'wsBase' | 'token'>;
  createSocket: SocketFactory;
  onEvent: (e: AppEvent) => void;
  /** For tests. */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

/** One reconnecting listener. Pause it in the background; resume brings it back. */
export class EventsSocket {
  private ws: SocketLike | null = null;
  private retry: unknown = null;
  private attempt = 0;
  private running = false;
  private final = false;

  constructor(private readonly opts: EventsSocketOptions) {}

  start(): void {
    if (this.final || this.running) return;
    if (!TOKEN_SAFE.test(this.opts.client.token)) {
      this.final = true;
      return;
    }
    this.running = true;
    this.open();
  }

  /** Closes the socket and stops retrying until `start()`. */
  stop(): void {
    this.running = false;
    this.clearRetry();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
  }

  private open(): void {
    const ws = this.opts.createSocket(
      `${this.opts.client.wsBase()}/ws/events`,
      ['openworker', this.opts.client.token],
      { origin: NATIVE_WS_ORIGIN },
    );
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
    };
    ws.onmessage = (ev) => {
      const e = parseAppEvent(ev.data);
      if (e) this.opts.onEvent(e);
    };
    ws.onerror = () => {};
    ws.onclose = (ev) => {
      this.ws = null;
      if (ev.code === CLOSE_POLICY) {
        this.final = true;
        this.running = false;
        return;
      }
      if (this.running) this.scheduleRetry();
    };
  }

  private scheduleRetry(): void {
    // 1 s, 2 s, 4 s … up to 30 s.
    const delay = Math.min(30_000, 1000 * 2 ** this.attempt);
    this.attempt += 1;
    const set = this.opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.retry = set(() => {
      this.retry = null;
      if (this.running) this.open();
    }, delay);
  }

  private clearRetry(): void {
    if (this.retry === null) return;
    (this.opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>)))(this.retry);
    this.retry = null;
  }
}
