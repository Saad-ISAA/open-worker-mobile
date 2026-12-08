// "Test and save": checks a server address and token step by step, so the app can say
// which half is wrong (the address or the token) and why.

import { ApiError, createClient } from './client';
import { NATIVE_WS_ORIGIN, type SocketFactory } from './session-socket';
import { normalizeServerUrl, transportRisk, type TransportRisk } from './url';

export type ValidationStepId = 'reach' | 'token' | 'kind' | 'settings' | 'live';

export type StepStatus = 'pending' | 'running' | 'ok' | 'warn' | 'fail' | 'skipped';

export type ValidationFailure =
  /** Nothing answered: DNS, port, firewall, VPN off, transport-security block. */
  | 'unreachable'
  /** Something answered, but it is not an OpenWorker server. */
  | 'not_openworker'
  | 'bad_token'
  /** A hosted OpenWorker Cloud service, which needs an account (not supported). */
  | 'cloud'
  /** http over a public network, and the caller did not allow sending the token unencrypted. */
  | 'insecure_transport'
  | 'error';

export interface ValidationStep {
  id: ValidationStepId;
  status: StepStatus;
  detail?: string;
}

export interface ValidationResult {
  /** True when the server can be saved (steps 1-4 passed; live updates may still warn). */
  ok: boolean;
  url: string;
  risk: TransportRisk;
  failure?: ValidationFailure;
  /** From an authenticated /v1/health. */
  model?: string | null;
  /** From /v1/settings, when the server reports it. */
  anyModelReady?: boolean;
  /** False when the live-updates socket could not open (REST still works). */
  liveUpdates: boolean;
  steps: ValidationStep[];
}

export interface ValidateOptions {
  /**
   * Send the token over plain http on a public network. Off by default: the person must
   * have confirmed it, because anyone on the path can read the token.
   */
  allowInsecure?: boolean;
  fetch?: typeof fetch;
  createSocket?: SocketFactory;
  onStep?: (steps: ValidationStep[]) => void;
  signal?: AbortSignal;
}

const STEP_IDS: ValidationStepId[] = ['reach', 'token', 'kind', 'settings', 'live'];

function wsProbe(createSocket: SocketFactory, url: string, token: string): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // already closed
      }
      resolve(ok);
    };
    const ws = createSocket(url, ['openworker', token], { origin: NATIVE_WS_ORIGIN });
    const timer = setTimeout(() => finish(false), 8000);
    ws.onopen = () => finish(true);
    ws.onclose = () => finish(false);
    ws.onerror = () => {};
  });
}

export async function validateServer(
  rawUrl: string,
  rawToken: string,
  opts: ValidateOptions = {},
): Promise<ValidationResult> {
  const url = normalizeServerUrl(rawUrl);
  const token = rawToken.trim();
  const steps: ValidationStep[] = STEP_IDS.map((id) => ({ id, status: 'pending' }));
  const result: ValidationResult = {
    ok: false,
    url,
    risk: transportRisk(url),
    liveUpdates: false,
    steps,
  };
  const set = (id: ValidationStepId, status: StepStatus, detail?: string) => {
    const i = STEP_IDS.indexOf(id);
    steps[i] = { id, status, ...(detail ? { detail } : {}) };
    opts.onStep?.(steps.map((s) => ({ ...s })));
  };
  const fail = (id: ValidationStepId, failure: ValidationFailure, detail?: string) => {
    set(id, 'fail', detail);
    for (const s of STEP_IDS.slice(STEP_IDS.indexOf(id) + 1)) set(s, 'skipped');
    result.failure = failure;
    return result;
  };

  const anon = createClient({ baseUrl: url, token: '', fetch: opts.fetch, timeoutMs: 8000 });
  const authed = createClient({ baseUrl: url, token, fetch: opts.fetch, timeoutMs: 10_000 });

  // 1. Reachable, and an OpenWorker server. Never send the token here.
  set('reach', 'running');
  try {
    const h = await anon.get<{ status?: string }>('/v1/health', { signal: opts.signal });
    if (!h || h.status !== 'ok') return fail('reach', 'not_openworker');
    set('reach', 'ok');
  } catch (e) {
    const kind = e instanceof ApiError ? e.kind : 'network';
    if (kind === 'network' || kind === 'timeout' || kind === 'aborted')
      return fail('reach', 'unreachable');
    return fail('reach', 'not_openworker', e instanceof ApiError ? e.message : undefined);
  }

  // Fail closed before the token leaves the device unencrypted.
  if (result.risk === 'cleartext_public' && !opts.allowInsecure)
    return fail('token', 'insecure_transport');

  // 2. /v1/health never answers 401: with a wrong token it simply leaves out `model`.
  set('token', 'running');
  try {
    const h = await authed.get<{ status?: string; model?: string | null }>('/v1/health', {
      signal: opts.signal,
    });
    if (!h || !('model' in h)) return fail('token', 'bad_token');
    result.model = h.model ?? null;
    set('token', 'ok');
  } catch {
    return fail('token', 'error');
  }

  // 3. A standalone server, not the hosted cloud service. 404 = older server = standalone.
  set('kind', 'running');
  try {
    const c = await authed.get<{ mode?: string }>('/v1/capabilities', { signal: opts.signal });
    if (c?.mode === 'cloud') return fail('kind', 'cloud');
    set('kind', 'ok');
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'not_found') set('kind', 'ok');
    else if (e instanceof ApiError && e.kind === 'unauthorized') return fail('kind', 'bad_token');
    else return fail('kind', 'error');
  }

  // 4. An authenticated read: definitive token check, and whether a model is ready.
  set('settings', 'running');
  try {
    const s = await authed.get<{ any_model_ready?: boolean }>('/v1/settings', {
      signal: opts.signal,
    });
    if (typeof s?.any_model_ready === 'boolean') result.anyModelReady = s.any_model_ready;
    set('settings', 'ok');
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'unauthorized') return fail('settings', 'bad_token');
    return fail('settings', 'error');
  }
  result.ok = true;

  // 5. Live updates. A failure is a warning: everything but streaming works over REST.
  if (!opts.createSocket) {
    set('live', 'skipped');
    return result;
  }
  set('live', 'running');
  result.liveUpdates = await wsProbe(opts.createSocket, `${authed.wsBase()}/ws/events`, token);
  set('live', result.liveUpdates ? 'ok' : 'warn');
  return result;
}
