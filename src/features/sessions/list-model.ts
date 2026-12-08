import { parseServerTime, type SessionInfo } from '@openworker-mobile/protocol';

export interface SessionSection {
  key: 'waiting' | 'pinned' | 'recent' | 'archived';
  title: string;
  data: SessionInfo[];
}

function updatedMs(s: SessionInfo): number {
  const t = parseServerTime(s.updated_at);
  return Number.isNaN(t) ? 0 : t;
}

const newestFirst = (a: SessionInfo, b: SessionInfo) => updatedMs(b) - updatedMs(a);

/**
 * Rows the main list shows: no internal ids (`__run__…`, already hidden by the server) and
 * no team workers, which belong under their lead's session.
 */
export function visibleSessions(sessions: SessionInfo[]): SessionInfo[] {
  return sessions.filter((s) => !s.session_id.startsWith('__') && s.team?.role !== 'worker');
}

/** Case-insensitive match on the title (or id) and the coworker, like the desktop search. */
export function matchesQuery(s: SessionInfo, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [s.title || s.session_id, s.agent].some((v) => (v ?? '').toLowerCase().includes(q));
}

/**
 * Needs you (sessions with prompts waiting), then Pinned, then Recent, then Archived
 * (collapsed by the screen); each newest first. A session shows in one section only.
 */
export function sectionSessions(
  sessions: SessionInfo[],
  opts: { query?: string; showArchived?: boolean } = {},
): SessionSection[] {
  const rows = visibleSessions(sessions).filter((s) => matchesQuery(s, opts.query ?? ''));
  const live = rows.filter((s) => !s.archived);
  const waiting = live.filter((s) => (s.attention ?? 0) > 0).sort(newestFirst);
  const settled = live.filter((s) => !((s.attention ?? 0) > 0));
  const pinned = settled.filter((s) => s.pinned).sort(newestFirst);
  const recent = settled.filter((s) => !s.pinned).sort(newestFirst);
  const archived = rows.filter((s) => s.archived).sort(newestFirst);
  const out: SessionSection[] = [];
  if (waiting.length) out.push({ key: 'waiting', title: 'Needs you', data: waiting });
  if (pinned.length) out.push({ key: 'pinned', title: 'Pinned', data: pinned });
  if (recent.length) out.push({ key: 'recent', title: 'Recent', data: recent });
  if (archived.length)
    out.push({
      key: 'archived',
      title: `Archived (${archived.length})`,
      data: opts.showArchived ? archived : [],
    });
  return out;
}

/** Total Inbox items waiting across sessions (the "N waiting for you" chip). */
export function waitingCount(sessions: SessionInfo[]): number {
  return visibleSessions(sessions).reduce((n, s) => n + (s.archived ? 0 : (s.attention ?? 0)), 0);
}

/** The desktop's compact age: now, 5m, 3h, 2d, 1w, 4mo, 1y. */
export function compactAge(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '';
  const t = parseServerTime(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  if (d < 30) return `${Math.floor(d / 7)}w`;
  if (d < 365) return `${Math.floor(d / 30)}mo`;
  return `${Math.floor(d / 365)}y`;
}
