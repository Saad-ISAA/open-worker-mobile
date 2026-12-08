import {
  QUESTION_SKIP,
  approvalItemFromPayload,
  directoryGateResolution,
  itemFromInbox,
  planGateResolution,
  planItemFromPayload,
  questionGateResolution,
  teamGateResolution,
  toolItemFromPayload,
} from '../cardPayloads';
import type { InboxItem } from '../wire';

function inbox(partial: Partial<InboxItem>): InboxItem {
  return {
    id: 'i1',
    session_id: 's1',
    kind: 'notification',
    title: '',
    body: '',
    state: 'pending',
    resolution: null,
    inbox: 'default',
    created_at: '2026-12-08T00:00:00Z',
    resolved_at: null,
    ...partial,
  };
}

describe('server payload → card item', () => {
  it('maps a permission_required payload', () => {
    const item = approvalItemFromPayload({
      tool_call_id: 'c1',
      name: 'shell',
      arguments: { command: 'rm -rf build' },
      reason: 'Deletes files',
      network_request: {
        reason: 'npm',
        hosts: [{ host: 'registry.npmjs.org', blocked_seconds_ago: 3 }],
      },
      readonly_ok: 1,
    });
    expect(item).toMatchObject({
      kind: 'approval',
      toolCallId: 'c1',
      name: 'shell',
      args: { command: 'rm -rf build' },
      reason: 'Deletes files',
      readonlyOk: true,
      networkRequest: {
        reason: 'npm',
        evidence: true,
        hosts: [{ host: 'registry.npmjs.org', blockedSecondsAgo: 3 }],
      },
    });
    expect(item.workerCall).toBeUndefined();
  });

  it('tolerates a payload that is not an object', () => {
    expect(approvalItemFromPayload(null)).toMatchObject({ kind: 'approval', name: '', reason: '' });
  });

  it('drops malformed plan steps', () => {
    const item = planItemFromPayload({
      plan: 'Do it',
      auto_approve: true,
      steps: [{ kind: 'edit', target: 'a.txt', risky: true }, { kind: 'edit' }, 'junk'],
    });
    expect(item.autoApprove).toBe(true);
    expect(item.steps).toEqual([
      { kind: 'edit', target: 'a.txt', destination: undefined, note: undefined, risky: true },
    ]);
  });

  it('fails closed on tool install', () => {
    expect(toolItemFromPayload({ name: 'trivy', installable: 'yes' }).installable).toBe(false);
  });
});

describe('Inbox row → card item', () => {
  it('reads the tool name of a parked approval from data.tool', () => {
    const item = itemFromInbox(
      inbox({
        kind: 'approval',
        tool_call_id: 'c9',
        data: { tool: 'shell', arguments: { command: 'ls' } },
        body: 'why',
      }),
    );
    expect(item).toMatchObject({
      kind: 'approval',
      name: 'shell',
      toolCallId: 'c9',
      reason: 'why',
    });
  });

  it('routes plan gates by data.gate', () => {
    expect(itemFromInbox(inbox({ kind: 'plan', data: { gate: 'team', members: [] } }))?.kind).toBe(
      'teamreq',
    );
    expect(itemFromInbox(inbox({ kind: 'plan', data: { gate: 'items', items: [] } }))?.kind).toBe(
      'itemsreq',
    );
    expect(itemFromInbox(inbox({ kind: 'plan', body: 'The plan' }))).toMatchObject({
      kind: 'planreq',
      plan: 'The plan',
    });
  });

  it('has no card for notifications or tool rows without a tool', () => {
    expect(itemFromInbox(inbox({ kind: 'notification' }))).toBeNull();
    expect(itemFromInbox(inbox({ kind: 'tool', data: {} }))).toBeNull();
  });
});

describe('Inbox resolutions', () => {
  it('match the desktop strings', () => {
    expect(planGateResolution(true)).toBe('{"approved":true,"mode":"interactive"}');
    expect(planGateResolution(false)).toBe('{"approved":false,"feedback":""}');
    expect(directoryGateResolution(false)).toBe('{"granted":false}');
    expect(directoryGateResolution(true, '/srv', true)).toBe(
      '{"granted":true,"path":"/srv","writable":true}',
    );
    expect(teamGateResolution(true)).toBe(
      '{"approved":true,"feedback":"","enable_chat":false,"members":[]}',
    );
    expect(questionGateResolution('Yes')).toBe('Yes');
    expect(questionGateResolution({ Color: 'Red', Size: QUESTION_SKIP })).toBe(
      '{"Color":"Red","Size":"__ocw_skip__"}',
    );
  });
});
