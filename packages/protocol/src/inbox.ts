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

/** The Inbox resolution string that answers a prompt the same way the socket frame would. */
export function resolutionForFrame(frame: ClientFrame): string | null {
  switch (frame.type) {
    case 'approval':
      return frame.decision;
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
  return r?.ok === false ? 'already_answered' : 'resolved';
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

/**
 * The pending Inbox row behind a live card: matched by tool call id when the card has one,
 * else the only pending row of that kind (the server keeps one pending prompt per session).
 */
export function findPendingRow(
  rows: InboxItem[],
  card: { toolCallId?: string; kind: InboxItem['kind'] },
): InboxItem | null {
  const pending = rows.filter((r) => r.state === 'pending');
  if (card.toolCallId) return pending.find((r) => r.tool_call_id === card.toolCallId) ?? null;
  const sameKind = pending.filter((r) => r.kind === card.kind);
  return sameKind.length === 1 ? sameKind[0] : null;
}
