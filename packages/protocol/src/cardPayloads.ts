// Adapted from OpenWorker surfaces/gui/src/cardPayloads.ts (MIT License, Copyright (c)
// 2024 Andrew Ng). See ../UPSTREAM.md.
//
// One place where a server payload becomes a card item, and where a card's answer
// becomes the message on the wire. The session view and the Inbox both go through
// here, so a payload renders the same wherever it lands.
//
// Local changes: payloads are accepted as `unknown` and read through an internal loose
// view; the plan answer accepts only the whitelisted modes (see frames.ts); the
// Inbox resolutions for every gate kind live here too (upstream builds some inline).

import type { Item, ItemOf } from './types';
import type { InboxItem, TeamMemberDecision } from './wire';

export type ApprovalItem = ItemOf<'approval'>;
export type PlanItem = ItemOf<'planreq'>;
export type TeamRequestItem = ItemOf<'teamreq'>;
export type ConnectorRequestItem = ItemOf<'connreq'>;
export type WorkItemsItem = ItemOf<'itemsreq'>;
export type DirectoryRequestItem = ItemOf<'dirreq'>;
export type ToolRequestItem = ItemOf<'toolreq'>;
export type QuestionItem = ItemOf<'question'>;

// Server payloads are open-shaped JSON. Inside this module they are read through a loose
// view; every builder returns a fully typed item.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = Record<string, any>;

function loose(payload: unknown): Loose {
  return payload && typeof payload === 'object' ? (payload as Loose) : {};
}

function optString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

// -- server payload → card item -------------------------------------------------
// The payload is the WebSocket event's `data` for an inline card, or the Inbox item's
// `data` for a parked one: the server sends the same fields in both places.

/** `permission_required`. */
export function approvalItemFromPayload(payload: unknown): ApprovalItem {
  const d = loose(payload);
  const net = d.network_request ? loose(d.network_request) : null;
  const worker = loose(d.worker_call);
  return {
    kind: 'approval',
    toolCallId: typeof d.tool_call_id === 'string' ? d.tool_call_id : undefined,
    name: String(d.name ?? ''),
    args: d.arguments,
    reason: String(d.reason ?? ''),
    category: optString(d.category),
    standingTarget: optString(d.standing_target),
    searchProvider: optString(d.search_provider),
    fetchProvider: optString(d.fetch_provider),
    siteWall: optString(d.site_wall),
    networkRequest: net
      ? {
          reason: String(net.reason || ''),
          evidence: net.evidence !== false,
          hosts: (Array.isArray(net.hosts) ? net.hosts : []).map((h: unknown) => {
            const host = loose(h);
            return {
              host: String(host.host || ''),
              blockedSecondsAgo:
                typeof host.blocked_seconds_ago === 'number' ? host.blocked_seconds_ago : null,
            };
          }),
        }
      : undefined,
    provenance: optString(d.provenance),
    reviewerUnsure: optString(d.reviewer_unsure),
    escalation: d.escalation || undefined,
    readonlyOk: !!d.readonly_ok,
    mcpDestination: d.mcp_destination || undefined,
    workerCall:
      typeof worker.tool === 'string' && worker.tool
        ? (worker as ApprovalItem['workerCall'])
        : undefined,
  };
}

/** `plan_proposed`. Steps arrive only from auto-approve; malformed steps are dropped. */
export function planItemFromPayload(payload: unknown): PlanItem {
  const d = loose(payload);
  const steps = Array.isArray(d.steps)
    ? d.steps
        .map(loose)
        .filter((s: Loose) => typeof s.kind === 'string' && typeof s.target === 'string')
        .map((s: Loose) => ({
          kind: s.kind as string,
          target: s.target as string,
          destination: optString(s.destination),
          note: optString(s.note),
          risky: !!s.risky,
        }))
    : undefined;
  return {
    kind: 'planreq',
    plan: typeof d.plan === 'string' ? d.plan : '',
    ...(steps ? { steps } : {}),
    ...(d.auto_approve ? { autoApprove: true } : {}),
  };
}

/** `team_proposed`, or a parked `gate: "team"` item. Missing fields stay undefined. */
export function teamItemFromPayload(payload: unknown): TeamRequestItem {
  const d = loose(payload);
  const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : undefined);
  return {
    kind: 'teamreq',
    title: d.title,
    summary: d.summary,
    groups: d.groups,
    planned_items: d.planned_items,
    toolCallId: typeof d.tool_call_id === 'string' ? d.tool_call_id : undefined,
    members: Array.isArray(d.members) ? d.members : [],
    enable_chat: !!d.enable_chat,
    note: d.note || '',
    offer: (obj(d.offer) as Record<string, string[]>) ?? {},
    other_connected: Array.isArray(d.other_connected) ? d.other_connected : [],
    lead_mode: typeof d.lead_mode === 'string' ? d.lead_mode : undefined,
    model_options: obj(d.model_options) as Record<string, string[]> | undefined,
    runnable_models: Array.isArray(d.runnable_models) ? d.runnable_models : undefined,
    lead_model: typeof d.lead_model === 'string' ? d.lead_model : undefined,
  };
}

/** `connector_requested`. */
export function connectorItemFromPayload(payload: unknown): ConnectorRequestItem {
  const d = loose(payload);
  return {
    kind: 'connreq',
    request: d.request === 'grant' ? 'grant' : 'connect',
    connector: d.connector || '',
    worker: d.worker || '',
    reason: d.reason || '',
  };
}

/** `items_proposed`, or a parked `gate: "items"` item. */
export function workItemsItemFromPayload(payload: unknown): WorkItemsItem {
  const d = loose(payload);
  return {
    kind: 'itemsreq',
    toolCallId: typeof d.tool_call_id === 'string' ? d.tool_call_id : undefined,
    title: d.title,
    summary: d.summary,
    targets: d.targets,
    external_actions: d.external_actions,
    activities: d.activities,
    workstreams: d.workstreams,
    final_acceptance: d.final_acceptance,
    items: Array.isArray(d.items) ? d.items : [],
    note: d.note || '',
  };
}

/** `directory_requested`. */
export function directoryItemFromPayload(payload: unknown): DirectoryRequestItem {
  const d = loose(payload);
  return {
    kind: 'dirreq',
    reason: d.reason || '',
    path: d.path || '',
    writable: !!d.writable,
    primary: !!d.primary,
  };
}

/** `tool_requested`. */
export function toolItemFromPayload(payload: unknown): ToolRequestItem {
  const d = loose(payload);
  return {
    kind: 'toolreq',
    tool: d.name || '',
    reason: d.reason || '',
    // Fail closed: only offer Install when the event says a pinned build exists.
    installable: d.installable === true,
    version: d.version || '',
    summary: d.summary || '',
    source: d.source || '',
  };
}

/** `question_requested` (ask_user in an attended session). */
export function questionItemFromPayload(payload: unknown): QuestionItem {
  const d = loose(payload);
  return {
    kind: 'question',
    question: d.question || '',
    options: d.options || [],
    allow_text: d.allow_text !== false,
    multi: !!d.multi,
    header: d.header || '',
    questions: d.questions || [],
  };
}

/** A live question wears the Inbox card (one question UI); this is the item it is given. */
export function liveQuestionInboxItem(q: QuestionItem, sessionId: string): InboxItem {
  return {
    id: 'live-question',
    session_id: sessionId,
    kind: 'question',
    title: q.question,
    body: '',
    state: 'pending',
    resolution: null,
    inbox: 'default',
    created_at: '',
    resolved_at: null,
    options: q.options,
    allow_text: q.allow_text,
    multi: q.multi,
    header: q.header,
    questions: q.questions,
  };
}

/**
 * Builds the card item for a parked Inbox row, the way the desktop's Inbox card reads it:
 * approval and tool rows name the tool in `data.tool`; a tool row's reason and a plain
 * plan's text are the row's `body`; team and items gates are `kind: "plan"` with
 * `data.gate`. Returns null for rows without a card (notifications, tool rows without a
 * tool name).
 */
export function itemFromInbox(inbox: InboxItem): Item | null {
  const d = inbox.data ?? {};
  switch (inbox.kind) {
    case 'approval':
      return approvalItemFromPayload({
        ...d,
        name: d.tool ?? d.name,
        reason: d.reason ?? inbox.body,
        tool_call_id: inbox.tool_call_id,
      });
    case 'directory':
      return directoryItemFromPayload({ ...d, reason: d.reason ?? inbox.body });
    case 'tool':
      return typeof d.tool === 'string'
        ? toolItemFromPayload({ ...d, name: d.tool, reason: inbox.body })
        : null;
    case 'connector':
      return connectorItemFromPayload({ ...d, reason: d.reason ?? inbox.body });
    case 'plan':
      if (d.gate === 'team' && Array.isArray(d.members)) return teamItemFromPayload(d);
      if (d.gate === 'items' && Array.isArray(d.items)) return workItemsItemFromPayload(d);
      return planItemFromPayload({ ...d, plan: d.plan ?? inbox.body });
    case 'question':
      return questionItemFromPayload({
        question: inbox.title,
        options: inbox.options,
        allow_text: inbox.allow_text,
        multi: inbox.multi,
        header: inbox.header,
        questions: inbox.questions,
      });
    default:
      return null;
  }
}

// -- card answer → Inbox resolution (parked gates) ----------------------------------
// The body of POST /v1/inbox/{id}/resolve is {resolution: string}. These build the string.

/** The sentinel the desktop sends for a skipped question (or skipped step of a grouped one). */
export const QUESTION_SKIP = '__ocw_skip__';

/** Approval rows in the Inbox answer "allow", "always_task" or "deny". */
export type InboxApprovalResolution = 'allow' | 'always_task' | 'deny';

export function directoryGateResolution(
  granted: boolean,
  path?: string,
  writable?: boolean,
): string {
  return granted
    ? JSON.stringify({ granted: true, path: path || '', writable: !!writable })
    : JSON.stringify({ granted: false });
}

export function toolGateResolution(approved: boolean): string {
  return JSON.stringify({ approved });
}

export function connectorGateResolution(approved: boolean): string {
  return JSON.stringify({ approved });
}

/**
 * A parked plan. The Inbox only approves into "interactive", like the desktop: switching
 * a session to a more autonomous mode is done in the session, where the person can see it.
 */
export function planGateResolution(approved: boolean, feedback?: string): string {
  return approved
    ? JSON.stringify({ approved: true, mode: 'interactive' })
    : JSON.stringify({ approved: false, feedback: feedback ?? '' });
}

export function teamGateResolution(
  approved: boolean,
  feedback?: string,
  enableChat?: boolean,
  members?: TeamMemberDecision[],
): string {
  return JSON.stringify({
    approved,
    feedback: feedback ?? '',
    enable_chat: !!enableChat,
    members: members ?? [],
  });
}

export function itemsGateResolution(approved: boolean, feedback?: string): string {
  return JSON.stringify({ approved, feedback: feedback ?? '' });
}

/** A single question answers with its text; a grouped one with a JSON map keyed by header. */
export function questionGateResolution(answer: string | Record<string, string>): string {
  return typeof answer === 'string' ? answer : JSON.stringify(answer);
}

/** Notifications are acknowledged with "seen". */
export const NOTIFICATION_SEEN = 'seen';
