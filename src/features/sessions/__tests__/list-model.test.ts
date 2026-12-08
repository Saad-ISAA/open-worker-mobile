import type { SessionInfo } from '@openworker-mobile/protocol';

import {
  compactAge,
  matchesQuery,
  sectionSessions,
  visibleSessions,
  waitingCount,
} from '../list-model';

function s(id: string, extra: Partial<SessionInfo> = {}): SessionInfo {
  return {
    session_id: id,
    title: id,
    workspace: '/w',
    agent: 'code',
    model: 'm',
    mode: 'interactive',
    updated_at: '2026-12-08T10:00:00Z',
    messages: 1,
    ...extra,
  };
}

describe('sessions list model', () => {
  const rows = [
    s('a', { updated_at: '2026-12-08T09:00:00Z' }),
    s('b', { updated_at: '2026-12-08T11:00:00Z', attention: 2 }),
    s('p', { pinned: true }),
    s('x', { archived: true, attention: 5 }),
    s('w', { team: { role: 'worker' } }),
    s('__run__1'),
  ];

  it('hides internal sessions and team workers', () => {
    expect(visibleSessions(rows).map((r) => r.session_id)).toEqual(['a', 'b', 'p', 'x']);
  });

  it('groups needs-you, pinned, recent (newest first) and collapsed archived', () => {
    const sections = sectionSessions(rows);
    expect(sections.map((x) => [x.key, x.data.map((r) => r.session_id)])).toEqual([
      ['waiting', ['b']],
      ['pinned', ['p']],
      ['recent', ['a']],
      ['archived', []],
    ]);
    expect(sections[0].title).toBe('Needs you');
    expect(sections[3].title).toBe('Archived (1)');
    expect(sectionSessions(rows, { showArchived: true })[3].data).toHaveLength(1);
  });

  it('searches title and coworker', () => {
    expect(matchesQuery(s('t', { title: 'Quarterly report' }), 'REPORT')).toBe(true);
    expect(matchesQuery(s('t', { agent: 'researcher' }), 'search')).toBe(true);
    expect(matchesQuery(s('t'), 'nope')).toBe(false);
    expect(sectionSessions(rows, { query: 'b' }).map((x) => x.key)).toEqual(['waiting']);
    expect(sectionSessions(rows, { query: 'a' }).map((x) => x.key)).toEqual(['recent']);
  });

  it('counts waiting items outside the archive', () => {
    expect(waitingCount(rows)).toBe(2);
  });

  it('formats compact ages', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    expect(compactAge('2026-12-08T11:59:30Z', now)).toBe('now');
    expect(compactAge('2026-12-08T11:55:00Z', now)).toBe('5m');
    expect(compactAge('2026-12-08T09:00:00Z', now)).toBe('3h');
    expect(compactAge('2026-12-05T12:00:00Z', now)).toBe('3d');
    expect(compactAge('2026-11-20T12:00:00Z', now)).toBe('2w');
    expect(compactAge('2026-08-01T12:00:00Z', now)).toBe('4mo');
    expect(compactAge('2024-12-01T12:00:00Z', now)).toBe('2y');
    expect(compactAge(null, now)).toBe('');
    // The server's zone-less UTC format.
    expect(compactAge('2026-12-08 11:55:00', now)).toBe('5m');
  });
});
