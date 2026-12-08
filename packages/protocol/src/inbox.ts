// Answering prompts through the Inbox: POST /v1/inbox/{id}/resolve targets one prompt by
// id, works without a socket and after one dropped, and is first-responder-wins across
// devices. The session socket's answer frames resolve "the session's pending prompt",
// whichever card was tapped, so the app prefers this path whenever it knows the id.

import {
  connectorGateResolution,
  directoryGateResolution,
  itemsGateResolution,
  questionGateResolution,
  teamGateResolution,
  toolGateResolution,
} from './cardPayloads';
import type { OpenWorkerClient } from './client';
import { PLAN_APPROVAL_MODES, type ClientFrame } from './frames';
import type { InboxItem } from './wire';

const INBOX_APPROVAL_DECISIONS = new Set<string>(['once', 'deny', 'always_task']);

/** The Inbox resolution string that answers a prompt the same way the socket frame would. */
export function resolutionForFrame(frame: ClientFrame): string | null {
  switch (frame.type) {
    case 'approval':
      // Only the decisions the desktop Inbox sends; the rest have no checked Inbox
      // equivalent and go over the session socket instead.
      return INBOX_APPROVAL_DECISIONS.has(frame.decision) ? frame.decision : null;
    case 'question_response':
      return questionGateResolution(frame.answer);
    case 'directory_response':
      return directoryGateResolution(frame.granted, frame.path, frame.writable);
    case 'tool_response':
      return toolGateResolution(frame.approved);
    case 'connector_response':
      return connectorGateResolution(frame.approved);
    case 'plan_response': {
      // Same whitelist as the frame builder: the server does not validate this mode.
      const mode =
        frame.mode && (PLAN_APPROVAL_MODES as readonly string[]).includes(frame.mode)
          ? frame.mode
          : 'interactive';
      return frame.approved
        ? JSON.stringify({ approved: true, mode })
        : JSON.stringify({ approved: false, feedback: frame.feedback ?? '' });
    }
    case 'team_response':
      return teamGateResolution(frame.approved, frame.feedback, frame.enable_chat, frame.members);
    case 'items_response':
      return itemsGateResolution(frame.approved, frame.feedback);
    default:
      return null;
  }
}

export type ResolveOutcome = 'resolved' | 'already_answered';

export class UnconfirmedResolveError extends Error {
  constructor() {
    super('The server did not confirm the answer');
    this.name = 'UnconfirmedResolveError';
  }
}

/** Resolves one prompt. `already_answered` means another device (or the agent) got there first. */
export async function resolveInboxItem(
  client: OpenWorkerClient,
  item: Pick<InboxItem, 'id' | 'machine'>,
  resolution: string,
): Promise<ResolveOutcome> {
  const r = await client.post<{ ok?: boolean }>(
    `/v1/inbox/${encodeURIComponent(item.id)}/resolve`,
    { resolution },
    { machineId: item.machine, allowOkFalse: true },
  );
  if (r?.ok === true) return 'resolved';
  if (r?.ok === false) return 'already_answered';
  // Anything else: do not claim success.
  throw new UnconfirmedResolveError();
}

export function listPendingInbox(
  client: OpenWorkerClient,
  opts: { sessionId?: string } = {},
): Promise<InboxItem[]> {
  return client
    .get<{ items?: InboxItem[] }>('/v1/inbox', {
      query: { state: 'pending', session_id: opts.sessionId },
    })
    .then((r) => (Array.isArray(r?.items) ? r.items : []));
}

/** Which gate a plan-kind row carries: team and work-items gates are plan rows too. */
export type PlanGate = 'plan' | 'team' | 'items';

/**
 * The pending Inbox row behind a live card, matched only by its tool call id (and, for plan
 * rows, the gate type). A card without a tool call id is never matched: guessing by kind
 * could answer a different prompt, so such cards use the session socket.
 */
export function findPendingRow(
  rows: InboxItem[],
  card: { toolCallId?: string; kind: InboxItem['kind']; gate?: PlanGate },
): InboxItem | null {
  if (!card.toolCallId) return null;
  const row = rows.find((r) => r.state === 'pending' && r.tool_call_id === card.toolCallId);
  if (!row || row.kind !== card.kind) return null;
  if (row.kind === 'plan') {
    const gate = row.data?.gate === 'team' ? 'team' : row.data?.gate === 'items' ? 'items' : 'plan';
    if (gate !== (card.gate ?? 'plan')) return null;
  }
  return row;
}
