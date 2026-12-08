import type { OpenWorkerClient } from '@openworker-mobile/protocol';

export interface Automation {
  id: string;
  title: string;
  instructions: string;
  /** Human schedule, e.g. "Every weekday at 08:00". */
  schedule: string;
  schedule_raw?: { kind?: string; cron?: string; fire_at?: number; timezone?: string };
  workspace?: string;
  agent?: string;
  enabled: boolean;
  /** Epoch seconds. */
  next_run?: number | null;
  last_run?: number | null;
  last_status?: 'ok' | 'error' | 'skipped' | 'running' | string | null;
  run_count?: number;
  notify_on_completion?: boolean;
  seen_runs_at?: number | null;
  always_allowed?: { entry: string; tool: string; target: string }[];
  unseen_runs?: number;
  unseen_failed?: boolean;
}

export interface AutomationRun {
  run_id: string;
  task_id: string;
  session_id: string;
  /** Epoch seconds. */
  started_at: number;
  finished_at?: number | null;
  status: 'running' | 'ok' | 'error' | 'skipped' | string;
  result_text?: string;
  artifacts?: string[];
  error?: string | null;
  trigger?: 'schedule' | 'manual' | 'catchup' | string;
  /** Optional health fields; absent on older servers. */
  health?: string;
  duration_ms?: number;
  total?: number;
}

export interface AutomationDetail {
  task: Automation;
  runs: AutomationRun[];
  failed_in_a_row?: { count: number; last_error?: string } | null;
}

const path = (id: string) => `/v1/automations/${encodeURIComponent(id)}`;

export async function listAutomations(client: OpenWorkerClient): Promise<Automation[]> {
  const r = await client.get<{ tasks?: Automation[] }>('/v1/automations');
  return Array.isArray(r?.tasks) ? r.tasks : [];
}

export class AutomationGoneError extends Error {
  constructor() {
    super('This automation no longer exists');
  }
}

export async function getAutomation(
  client: OpenWorkerClient,
  id: string,
): Promise<AutomationDetail> {
  // The server answers {error: "not found"} with HTTP 200 and no `ok` key.
  const r = await client.get<AutomationDetail & { error?: string }>(path(id));
  if (!r?.task) throw new AutomationGoneError();
  return {
    task: r.task,
    runs: Array.isArray(r.runs) ? r.runs : [],
    failed_in_a_row: r.failed_in_a_row,
  };
}

export function setEnabled(client: OpenWorkerClient, id: string, enabled: boolean) {
  return client.patch(path(id), { enabled });
}

export function revokeRule(client: OpenWorkerClient, id: string, entry: string) {
  return client.patch(path(id), { revoke: entry });
}

export function deleteAutomation(client: OpenWorkerClient, id: string) {
  return client.delete(path(id));
}

/** Call only after the detail has loaded, or every run would look already seen. */
export function markSeen(client: OpenWorkerClient, id: string) {
  return client.post(`${path(id)}/seen`, {});
}

export interface PreparedRun {
  run_id: string;
  session_id: string;
  workspace: string;
  agent?: string;
  prompt: string;
}

/** Step 1 of Run now: the server records a running run and makes its folder; nothing runs yet. */
export function prepareRun(
  client: OpenWorkerClient,
  id: string,
): Promise<PreparedRun & { ok: boolean }> {
  return client.post<PreparedRun & { ok: boolean }>(`${path(id)}/run`, {});
}

/** Last step of Run now, after the turn ends. Idempotent: only changes a run still running. */
export function finalizeRun(client: OpenWorkerClient, taskId: string, runId: string) {
  return client.post(`${path(taskId)}/runs/${encodeURIComponent(runId)}/finalize`, {});
}

export function unseenTotal(tasks: Automation[]): number {
  return tasks.reduce((n, t) => n + (t.unseen_runs ?? 0), 0);
}

/** "Mon 08:00"-style local time for an epoch-seconds value. */
export function formatWhen(epochSeconds?: number | null): string {
  if (!epochSeconds) return '';
  return new Date(epochSeconds * 1000).toLocaleString(undefined, {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
  });
}
