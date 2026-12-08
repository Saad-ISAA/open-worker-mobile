import { createClient } from '../client';
import {
  approvalMessage,
  directoryResponseMessage,
  planResponseMessage,
  questionResponseMessage,
  teamResponseMessage,
  toolResponseMessage,
  type PlanApprovalMode,
} from '../frames';
import { findPendingRow, resolutionForFrame, resolveInboxItem } from '../inbox';
import type { InboxItem } from '../wire';

const row = (p: Partial<InboxItem>): InboxItem => ({
  id: 'i',
  session_id: 's',
  kind: 'approval',
  title: '',
  body: '',
  state: 'pending',
  resolution: null,
  inbox: 'default',
  created_at: '',
  resolved_at: null,
  ...p,
});

describe('resolutionForFrame', () => {
  it('matches the desktop Inbox strings', () => {
    expect(resolutionForFrame(approvalMessage('once'))).toBe('once');
    expect(resolutionForFrame(questionResponseMessage('Yes'))).toBe('Yes');
    expect(resolutionForFrame(directoryResponseMessage(false))).toBe('{"granted":false}');
    expect(resolutionForFrame(toolResponseMessage(true))).toBe('{"approved":true}');
    expect(resolutionForFrame(planResponseMessage(true, 'interactive'))).toBe(
      '{"approved":true,"mode":"interactive"}',
    );
    expect(resolutionForFrame(planResponseMessage(false))).toBe('{"approved":false,"feedback":""}');
    expect(resolutionForFrame(teamResponseMessage(true))).toBe(
      '{"approved":true,"feedback":"","enable_chat":false,"members":[]}',
    );
    expect(resolutionForFrame({ type: 'interrupt' })).toBeNull();
    // Decisions without a checked Inbox equivalent go over the socket.
    expect(resolutionForFrame(approvalMessage('readonly_session'))).toBeNull();
  });

  it('never forwards an unlisted plan mode', () => {
    const frame = {
      type: 'plan_response' as const,
      approved: true,
      mode: 'dangerously-bypass-approvals' as PlanApprovalMode,
    };
    expect(resolutionForFrame(frame)).toBe('{"approved":true,"mode":"interactive"}');
  });
});

describe('findPendingRow', () => {
  const rows = [
    row({ id: 'a', tool_call_id: 'c1' }),
    row({ id: 'b', kind: 'question' }),
    row({ id: 't', kind: 'plan', tool_call_id: 'c2', data: { gate: 'team' } }),
  ];
  it('matches only by tool call id, kind and gate', () => {
    expect(findPendingRow(rows, { toolCallId: 'c1', kind: 'approval' })?.id).toBe('a');
    expect(findPendingRow(rows, { toolCallId: 'zz', kind: 'approval' })).toBeNull();
    expect(findPendingRow(rows, { toolCallId: 'c1', kind: 'question' })).toBeNull();
    expect(findPendingRow(rows, { toolCallId: 'c2', kind: 'plan', gate: 'team' })?.id).toBe('t');
    expect(findPendingRow(rows, { toolCallId: 'c2', kind: 'plan', gate: 'items' })).toBeNull();
  });
  it('never guesses a row for a card without a tool call id', () => {
    expect(findPendingRow(rows, { kind: 'question' })).toBeNull();
  });
});

describe('resolveInboxItem', () => {
  it('posts the resolution and reports a lost race', async () => {
    const bodies: string[] = [];
    let ok: boolean | undefined = true;
    const client = createClient({
      baseUrl: 'https://a.example',
      token: 't'.repeat(32),
      fetch: (async (url: RequestInfo | URL, init: RequestInit = {}) => {
        bodies.push(`${String(url)} ${init.body}`);
        return new Response(JSON.stringify({ ok }), { status: 200 });
      }) as typeof fetch,
    });
    expect(await resolveInboxItem(client, { id: 'x/1' }, 'deny')).toBe('resolved');
    ok = false;
    expect(await resolveInboxItem(client, { id: 'x/1' }, 'deny')).toBe('already_answered');
    ok = undefined;
    await expect(resolveInboxItem(client, { id: 'x/1' }, 'deny')).rejects.toThrow(
      'did not confirm',
    );
    expect(bodies[0]).toBe('https://a.example/v1/inbox/x%2F1/resolve {"resolution":"deny"}');
  });
});
