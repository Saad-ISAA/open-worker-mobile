import type { AutomationRun } from './api';

const TONES = { ok: 'ok', error: 'danger', skipped: 'neutral', running: 'accent' } as const;

export type RunTone = (typeof TONES)[keyof typeof TONES];

export function runStatusTone(status: string): RunTone {
  return TONES[status as keyof typeof TONES] ?? 'neutral';
}

/** How the run started, as the desktop names it. */
export function runHeadline(r: AutomationRun): string {
  if (r.trigger === 'manual') return 'Run now';
  if (r.trigger === 'catchup') return 'Catch-up';
  return 'Scheduled';
}

function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** The second line of a run row: files, time taken and health warnings. */
export function runDetails(r: AutomationRun): string {
  const parts: string[] = [];
  if (r.health === 'failed' && r.status === 'ok') parts.push('Said ok, but checks failed');
  if (r.health === 'did_not_finish') parts.push('Did not finish');
  const files = r.artifacts?.length ?? 0;
  if (files) parts.push(`${files} ${files === 1 ? 'file' : 'files'}`);
  if (r.duration_ms) parts.push(duration(r.duration_ms));
  return parts.join(' · ');
}
