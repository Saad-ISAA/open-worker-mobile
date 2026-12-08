// REST client for an unmodified OpenWorker server.
//
// Every request carries the raw access token in `X-OpenWorker-Token` (the server compares
// it as-is). No Origin header is set: the server lets requests without one through, and a
// native app has no browser origin to claim. The client never logs, and its errors never
// include, the token or request headers.

import { normalizeServerUrl, wsUrlFromHttp } from './url';

export type ApiErrorKind =
  /** 401 from the server itself: the token is wrong or was rotated. */
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  /** 503 from the machines proxy: the joined machine is offline or unreachable. */
  | 'machine_offline'
  /** 504 from the machines proxy, or no answer within the client timeout. */
  | 'timeout'
  /** Other 4xx. */
  | 'http'
  /** 5xx. */
  | 'server'
  /** The request never reached the server (DNS, TLS, refused, offline). */
  | 'network'
  /** HTTP 200 with `{ok: false, error}`: many routes report failures this way. */
  | 'failure'
  /** The request was cancelled by the caller. */
  | 'aborted';

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly status?: number,
    /** The server's own error text, when it sent one. */
    readonly serverMessage?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** Route the call to a joined machine through this server's proxy. */
  machineId?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Skip the `{ok: false}` check (for routes whose `ok` field means something else). */
  allowOkFalse?: boolean;
}

export interface ClientOptions {
  baseUrl: string;
  token: string;
  /** Defaults to 60 s, the server's machine RPC timeout. */
  timeoutMs?: number;
  /** Called when this server (not a proxied machine) answers 401. */
  onUnauthorized?: () => void;
  fetch?: typeof fetch;
}

export interface OpenWorkerClient {
  readonly baseUrl: string;
  /** The HTTP base for engine routes: this server, or a joined machine through its proxy. */
  engineBase(machineId?: string): string;
  /** The WebSocket base matching `engineBase`. */
  wsBase(machineId?: string): string;
  /** The token, for the WebSocket subprotocol. Keep it in memory only. */
  readonly token: string;
  request<T = unknown>(method: HttpMethod, path: string, opts?: RequestOptions): Promise<T>;
  get<T = unknown>(path: string, opts?: Omit<RequestOptions, 'body'>): Promise<T>;
  post<T = unknown>(path: string, body?: unknown, opts?: RequestOptions): Promise<T>;
  put<T = unknown>(path: string, body?: unknown, opts?: RequestOptions): Promise<T>;
  patch<T = unknown>(path: string, body?: unknown, opts?: RequestOptions): Promise<T>;
  delete<T = unknown>(path: string, opts?: RequestOptions): Promise<T>;
}

const DEFAULT_TIMEOUT_MS = 60_000;

function machinePrefix(machineId: string | undefined): string {
  if (!machineId) return '';
  if (machineId.startsWith('cloud:')) {
    throw new ApiError('http', 'Cloud machines are not supported by this app');
  }
  return `/v1/machines/${encodeURIComponent(machineId)}/p`;
}

function buildQuery(query: Record<string, QueryValue> | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    params.append(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

function errorText(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return typeof body === 'string' && body ? body : undefined;
  const b = body as Record<string, unknown>;
  for (const key of ['error', 'detail', 'message']) {
    const v = b[key];
    if (typeof v === 'string' && v) return v;
    if (v && typeof v === 'object') {
      const msg = (v as Record<string, unknown>).message ?? (v as Record<string, unknown>).msg;
      if (typeof msg === 'string') return msg;
    }
  }
  if (Array.isArray(b.detail)) {
    const first = b.detail[0] as Record<string, unknown> | undefined;
    if (first && typeof first.msg === 'string') return first.msg;
  }
  return undefined;
}

function kindForStatus(status: number, viaMachine: boolean): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 503 && viaMachine) return 'machine_offline';
  if (status === 504) return 'timeout';
  if (status >= 500) return 'server';
  return 'http';
}

export function createClient(options: ClientOptions): OpenWorkerClient {
  const baseUrl = normalizeServerUrl(options.baseUrl);
  const token = options.token;
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const defaultTimeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const engineBase = (machineId?: string) => baseUrl + machinePrefix(machineId);
  const wsBase = (machineId?: string) => wsUrlFromHttp(baseUrl) + machinePrefix(machineId);

  async function request<T>(
    method: HttpMethod,
    path: string,
    opts: RequestOptions = {},
  ): Promise<T> {
    if (!path.startsWith('/')) throw new ApiError('http', `Path must start with "/": ${path}`);
    const viaMachine = !!opts.machineId;
    const url = engineBase(opts.machineId) + path + buildQuery(opts.query);
    const label = `${method} ${path}`;

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, opts.timeoutMs ?? defaultTimeout);
    const onCallerAbort = () => controller.abort();
    if (opts.signal) {
      if (opts.signal.aborted) controller.abort();
      else opts.signal.addEventListener('abort', onCallerAbort, { once: true });
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-OpenWorker-Token': token,
    };
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    let res: Response;
    try {
      res = await doFetch(url, { method, headers, body, signal: controller.signal });
    } catch {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onCallerAbort);
      if (timedOut) throw new ApiError('timeout', `${label} timed out`);
      if (opts.signal?.aborted) throw new ApiError('aborted', `${label} was cancelled`);
      throw new ApiError('network', `Could not reach the server (${label})`);
    }

    let text = '';
    try {
      text = await res.text();
    } catch {
      text = '';
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onCallerAbort);
    }
    let parsed: unknown = undefined;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      const kind = kindForStatus(res.status, viaMachine);
      // Only this server's own 401 means the saved token is no longer valid. A proxied
      // machine answering 401 is that machine's problem.
      if (kind === 'unauthorized' && !viaMachine) options.onUnauthorized?.();
      const serverMessage = errorText(parsed);
      throw new ApiError(kind, `${label} failed (${res.status})`, res.status, serverMessage);
    }

    if (
      !opts.allowOkFalse &&
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).ok === false
    ) {
      const serverMessage = errorText(parsed) ?? 'The server reported a failure';
      throw new ApiError('failure', serverMessage, res.status, serverMessage);
    }
    return parsed as T;
  }

  return {
    baseUrl,
    token,
    engineBase,
    wsBase,
    request,
    get: (path, opts) => request('GET', path, opts),
    post: (path, body, opts) => request('POST', path, { ...opts, body }),
    put: (path, body, opts) => request('PUT', path, { ...opts, body }),
    patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
    delete: (path, opts) => request('DELETE', path, opts),
  };
}

/**
 * Checks an address and token. `/v1/health` never asks for a token, so it only proves
 * the server is there; `/v1/sessions` proves the token.
 */
export async function verifyServer(
  client: OpenWorkerClient,
  signal?: AbortSignal,
): Promise<
  | { ok: true }
  | {
      ok: false;
      reason: 'unreachable' | 'not_openworker' | 'bad_token' | 'error';
      error?: ApiError;
    }
> {
  try {
    const health = await client.get<{ status?: string }>('/v1/health', {
      signal,
      timeoutMs: 10_000,
    });
    if (!health || health.status !== 'ok') return { ok: false, reason: 'not_openworker' };
  } catch (e) {
    const err = e instanceof ApiError ? e : undefined;
    const reason =
      err?.kind === 'network' || err?.kind === 'timeout' ? 'unreachable' : 'not_openworker';
    return { ok: false, reason, error: err };
  }
  try {
    await client.get('/v1/sessions', { signal, timeoutMs: 15_000 });
    return { ok: true };
  } catch (e) {
    const err = e instanceof ApiError ? e : undefined;
    return { ok: false, reason: err?.kind === 'unauthorized' ? 'bad_token' : 'error', error: err };
  }
}
