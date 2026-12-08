// The live session socket: /ws/session/{id}.
//
// The server keeps no event log and has no replay cursor, so after every (re)connect the
// client rebuilds state itself: wait for `ready`, then fetch the transcript and the
// session's pending Inbox items. Consumers get the frames and a `resynced` snapshot.

import { ApiError, type OpenWorkerClient } from './client';
import { MESSAGE_LIMITS, type ClientFrame } from './frames';
import type { EventType, WsEvent } from './types';
import type { ConversationMessage, InboxItem } from './wire';

/** The minimal WebSocket surface this client needs (browser and React Native both fit). */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export type SocketFactory = (
  url: string,
  protocols: string[],
  headers: Record<string, string>,
) => SocketLike;

const OPEN = 1;

/** The server closes a session it cannot build with this code. Final: never reconnect. */
export const WS_CLOSE_SESSION_REFUSED = 4403;
/** Policy violation: bad token, refused Origin, or the inbound rate limit. */
export const WS_CLOSE_POLICY = 1008;
/** The desktop's reconnect schedule. */
export const SESSION_RECONNECT_MS = [1000, 2000, 4000, 8000, 15000];

/**
 * The server only accepts browser Origins on localhost. React Native's WebSocket adds an
 * Origin derived from the URL unless one is given (Android always, iOS through
 * SocketRocket), so a remote server would refuse the handshake. A native app has no
 * browser origin; it presents the loopback origin the server allows.
 */
export const NATIVE_WS_ORIGIN = 'http://localhost';

/** Characters a WebSocket subprotocol may contain (RFC 6455 token). */
const WS_TOKEN_SAFE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export type SocketStatus =
  | 'idle'
  | 'connecting'
  | 'open'
  | 'reconnecting'
  | 'paused'
  | 'closed'
  /** The server refused to build this session (4403). Final. */
  | 'refused'
  /** The server rejects the token. Final until the token is changed. */
  | 'token_rejected'
  /**
   * The server sent an error and closed before `ready` (for example "no valid workspace"
   * for a code session opened without a folder). Not retried; `lastError` has the reason.
   * Calling `connect()` again tries once more.
   */
  | 'failed';

export interface ResyncSnapshot {
  /** The `ready` frame's data. */
  ready: Record<string, unknown>;
  /** True when a turn is in flight. */
  running: boolean;
  messages: ConversationMessage[];
  inbox: InboxItem[];
  /** True on the first connect, false after a reconnect. */
  initial: boolean;
}

export interface SessionSocketHandlers {
  onFrame?: (event: WsEvent) => void;
  onStatus?: (status: SocketStatus) => void;
  onResynced?: (snapshot: ResyncSnapshot) => void;
  /** Resync failed (the socket stays up; the caller may show stale data). */
  onResyncError?: (error: unknown) => void;
}

export interface SessionSocketOptions {
  client: OpenWorkerClient;
  sessionId: string;
  machineId?: string;
  workspace?: string;
  agent?: string;
  createSocket: SocketFactory;
  handlers?: SessionSocketHandlers;
  backoffMs?: number[];
  /** Handshake failures in a row before the token is checked over REST. */
  handshakeFailuresBeforeCheck?: number;
}

export type SendResult = 'sent' | 'queued';

export class SessionSocket {
  private ws: SocketLike | null = null;
  private status: SocketStatus = 'idle';
  private attempts = 0;
  private handshakeFailures = 0;
  private everOpened = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private outbox: string[] = [];
  private sentAt: number[] = [];
  private resyncSeq = 0;
  private error: string | null = null;
  private readonly url: string;
  private readonly backoff: number[];

  constructor(private readonly opts: SessionSocketOptions) {
    const params = new URLSearchParams();
    if (opts.workspace) params.set('workspace', opts.workspace);
    if (opts.agent) params.set('agent', opts.agent);
    const q = params.toString();
    this.url = `${opts.client.wsBase(opts.machineId)}/ws/session/${encodeURIComponent(opts.sessionId)}${q ? `?${q}` : ''}`;
    this.backoff = opts.backoffMs ?? SESSION_RECONNECT_MS;
  }

  getStatus(): SocketStatus {
    return this.status;
  }

  /** The server's last error frame text, if any. */
  get lastError(): string | null {
    return this.error;
  }

  /** Opens the socket. Safe to call again after `pause()`. */
  connect(): void {
    if (this.isFinal() || this.status === 'open' || this.status === 'connecting') return;
    if (!WS_TOKEN_SAFE.test(this.opts.client.token)) {
      // The server compares the subprotocol to the raw token, so a token with other
      // characters can never open a socket.
      this.setStatus('token_rejected');
      return;
    }
    this.clearRetry();
    this.setStatus(this.everOpened ? 'reconnecting' : 'connecting');
    const ws = this.opts.createSocket(this.url, ['openworker', this.opts.client.token], {
      origin: NATIVE_WS_ORIGIN,
    });
    this.ws = ws;
    let opened = false;
    let ready = false;
    let preReadyError: string | null = null;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      opened = true;
      this.attempts = 0;
      this.handshakeFailures = 0;
      this.setStatus('open');
      this.flush();
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let frame: WsEvent;
      try {
        const parsed = JSON.parse(String(ev.data)) as { type?: unknown; data?: unknown };
        if (typeof parsed?.type !== 'string') return;
        frame = { type: parsed.type as EventType, data: parsed.data };
      } catch {
        return; // malformed frame: ignore
      }
      if (frame.type === 'error') {
        const d = frame.data as { error?: unknown } | null;
        this.error = typeof d?.error === 'string' ? d.error : 'Unknown error';
        if (!ready) preReadyError = this.error;
      }
      if (frame.type === 'ready') {
        ready = true;
        this.error = null;
      }
      this.opts.handlers?.onFrame?.(frame);
      if (frame.type === 'ready') this.resync(frame.data);
    };
    ws.onerror = () => {
      // onclose follows; nothing to do here.
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.status === 'paused' || this.status === 'closed') return;
      if (ev.code === WS_CLOSE_SESSION_REFUSED) {
        this.setStatus('refused');
        return;
      }
      if (preReadyError && !ready) {
        // The server explained why it could not build the session: retrying the same
        // request would only repeat it.
        this.setStatus('failed');
        return;
      }
      if (opened) this.everOpened = true;
      else this.handshakeFailures += 1;
      const threshold = this.opts.handshakeFailuresBeforeCheck ?? 3;
      if (
        !opened &&
        this.handshakeFailures >= threshold &&
        this.handshakeFailures % threshold === 0
      ) {
        void this.checkToken();
      }
      this.scheduleRetry();
    };
  }

  /** Sends a frame now, or queues it until the socket is open. */
  send(frame: ClientFrame): SendResult {
    if (this.isFinal()) throw new Error(`Session socket is ${this.status}`);
    const data = JSON.stringify(frame);
    if (data.length > MESSAGE_LIMITS.frameBytes) throw new Error('Message is too large to send');
    this.outbox.push(data);
    this.flush();
    return this.outbox.length === 0 ? 'sent' : 'queued';
  }

  /** Frames waiting for the socket. */
  get queued(): number {
    return this.outbox.length;
  }

  /**
   * Closes the socket while the app is in the background (the server drops a socket that
   * stops reading after 15 s). Queued frames are kept; `resume()` reconnects and resyncs.
   */
  pause(): void {
    if (this.isFinal() || this.status === 'closed') return;
    this.clearRetry();
    this.setStatus('paused');
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000, 'background');
  }

  resume(): void {
    if (this.status !== 'paused') return;
    this.attempts = 0;
    this.connect();
  }

  /** Closes for good. */
  close(): void {
    this.clearRetry();
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.outbox = [];
    const ws = this.ws;
    this.ws = null;
    this.setStatus('closed');
    ws?.close(1000, 'closed');
  }

  private isFinal(): boolean {
    return (
      this.status === 'refused' || this.status === 'token_rejected' || this.status === 'closed'
    );
  }

  private setStatus(status: SocketStatus) {
    if (this.status === status) return;
    this.status = status;
    this.opts.handlers?.onStatus?.(status);
  }

  private scheduleRetry() {
    if (this.isFinal()) return;
    const delay = this.backoff[Math.min(this.attempts, this.backoff.length - 1)];
    this.attempts += 1;
    this.setStatus('reconnecting');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  private clearRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  /** Handshakes keep failing: ask REST whether the token is still good. */
  private async checkToken() {
    try {
      await this.opts.client.get('/v1/sessions', { timeoutMs: 15_000 });
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'unauthorized') {
        this.clearRetry();
        this.ws?.close();
        this.ws = null;
        this.setStatus('token_rejected');
      }
    }
  }

  /** Sends queued frames, staying under the server's inbound rate limit. */
  private flush() {
    if (!this.ws || this.ws.readyState !== OPEN || this.status !== 'open') return;
    const now = Date.now();
    this.sentAt = this.sentAt.filter((t) => now - t < MESSAGE_LIMITS.frameWindowMs);
    // Leave a margin below the server's 30 frames per 10 s.
    const budget = MESSAGE_LIMITS.framesPerWindow - 2;
    while (this.outbox.length && this.sentAt.length < budget) {
      const data = this.outbox.shift()!;
      this.ws.send(data);
      this.sentAt.push(now);
    }
    if (this.outbox.length && !this.flushTimer) {
      const wait = MESSAGE_LIMITS.frameWindowMs - (now - this.sentAt[0]) + 10;
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null;
        this.flush();
      }, wait);
    }
  }

  private async resync(readyData: unknown) {
    const seq = ++this.resyncSeq;
    const initial = !this.everOpened;
    this.everOpened = true;
    const ready =
      readyData && typeof readyData === 'object' ? (readyData as Record<string, unknown>) : {};
    const { client, sessionId, machineId } = this.opts;
    const id = encodeURIComponent(sessionId);
    try {
      const [msgs, inbox] = await Promise.all([
        client.get<{ messages?: ConversationMessage[] }>(`/v1/sessions/${id}/messages`, {
          machineId,
        }),
        client.get<{ items?: InboxItem[] }>('/v1/inbox', {
          machineId,
          query: { session_id: sessionId },
        }),
      ]);
      if (seq !== this.resyncSeq || this.isFinal()) return;
      this.opts.handlers?.onResynced?.({
        ready,
        running: ready.running === true,
        messages: Array.isArray(msgs?.messages) ? msgs.messages : [],
        inbox: Array.isArray(inbox?.items) ? inbox.items : [],
        initial,
      });
    } catch (e) {
      if (seq === this.resyncSeq) this.opts.handlers?.onResyncError?.(e);
    }
  }
}
