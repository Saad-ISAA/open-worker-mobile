// Adapted from OpenWorker surfaces/gui/src/itemsFromMessages.ts (MIT License,
// Copyright (c) 2024 Andrew Ng). See ../UPSTREAM.md.
//
// Maps the raw transcript from GET /v1/sessions/{id}/messages into transcript items.
// The mapping is the same as upstream; local changes only narrow `unknown` values
// explicitly instead of reading them as `any`.

import type { Attachment, Item } from './types';
import type { ConversationMessage, ToolCall } from './wire';

type Rec = Record<string, unknown>;

function asRecord(value: unknown): Rec | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null;
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

interface ApprovalMeta {
  origin: string;
  note?: string;
  grant?: string;
  effect?: string;
  tier?: string;
}

interface Outcome {
  status?: string;
  exitCode?: number | null;
  timedOut?: boolean;
  background?: boolean;
}

export function itemsFromMessages(messages: ConversationMessage[] | null | undefined): Item[] {
  const items: Item[] = [];
  // Tool results indexed by tool_call_id, so replayed tool rows can show their output.
  const results: Record<string, string> = {};
  // `_display` on a tool message = user-facing metadata the agent never saw.
  const hiddenCounts: Record<string, number> = {};
  // Who cleared (or refused) the call, persisted so the chips survive reload.
  const approvalMeta: Record<string, ApprovalMeta> = {};
  // The call's outcome: a failed status, and a shell command's exit code / time-out / background.
  const outcomes: Record<string, Outcome> = {};

  for (const m of messages || []) {
    if (m.role !== 'tool' || !m.tool_call_id) continue;
    const id = m.tool_call_id;
    results[id] = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
    const d = asRecord(m._display);
    if (!d) continue;
    const hidden = Number(d.hidden_by_filters || 0);
    if (hidden > 0) hiddenCounts[id] = hidden;
    if (d.approval_origin)
      approvalMeta[id] = {
        origin: String(d.approval_origin),
        ...(d.approval_note ? { note: String(d.approval_note) } : {}),
        ...(d.approval_grant ? { grant: String(d.approval_grant) } : {}),
        ...(d.approval_effect ? { effect: String(d.approval_effect) } : {}),
        ...(d.approval_tier ? { tier: String(d.approval_tier) } : {}),
      };
    if (d.status || 'exit_code' in d || d.timed_out || d.background)
      outcomes[id] = {
        ...(d.status ? { status: String(d.status) } : {}),
        ...('exit_code' in d
          ? { exitCode: typeof d.exit_code === 'number' ? d.exit_code : null }
          : {}),
        ...(d.timed_out ? { timedOut: true } : {}),
        ...(d.background ? { background: true } : {}),
      };
  }

  for (const m of messages || []) {
    if (m.role === 'user') {
      // Connector message → structured card; display renders from the source sidecar.
      if (m.source?.connector) {
        items.push({ kind: 'connector', source: m.source });
        continue;
      }
      const user = userItemFromContent(m.content);
      // Force-run (`/skill …`): `_display` holds the line the user typed.
      if (typeof m._display === 'string' && m._display) user.text = m._display;
      if (typeof m.ts === 'number') user.ts = m.ts;
      if (typeof m.mid === 'string') user.mid = m.mid;
      if (user.text || user.attachments?.length) items.push(user);
    } else if (m.role === 'assistant') {
      const text = str(m.content) ?? '';
      if (text || m.reasoning)
        items.push({
          kind: 'assistant',
          text,
          ...(typeof m.ts === 'number' ? { ts: m.ts } : {}),
          ...(m.reasoning ? { reasoning: m.reasoning } : {}),
          ...(typeof m.mid === 'string' ? { mid: m.mid } : {}),
        });
      for (const tc of m.tool_calls || [])
        items.push(toolItem(tc, results, hiddenCounts, approvalMeta, outcomes));
    } else if (m.role === 'notice') {
      items.push(noticeItem(m));
    }
    if (m.role === 'tool') {
      const created = asRecord(asRecord(m._display)?.team_created);
      if (created && typeof created.team_id === 'string' && Array.isArray(created.workers))
        items.push({
          kind: 'teamcreated',
          teamId: created.team_id,
          workers: created.workers as { actor: string; persona: string }[],
          ts: m.ts,
        });
    }
    // System messages are omitted; tool-result messages are folded into the tool row above.
  }
  return items;
}

function toolItem(
  tc: ToolCall,
  results: Record<string, string>,
  hiddenCounts: Record<string, number>,
  approvalMeta: Record<string, ApprovalMeta>,
  outcomes: Record<string, Outcome>,
): Item {
  let args: unknown = {};
  try {
    args = JSON.parse(tc.function?.arguments || '{}');
  } catch {
    args = {};
  }
  const hidden = hiddenCounts[tc.id];
  const meta = approvalMeta[tc.id];
  const outcome = outcomes[tc.id] || {};
  // A denial (by the reviewer or the user) must not replay as a green step, and a call
  // that failed must not either.
  const denied = meta && (meta.origin === 'reviewer_denied' || meta.grant === 'deny');
  return {
    kind: 'tool',
    id: tc.id,
    ...(tc.id ? { callId: tc.id } : {}),
    name: tc.function?.name ?? '',
    args,
    status: denied ? 'denied' : outcome.status || 'ok',
    preview: results[tc.id],
    ...('exitCode' in outcome ? { exitCode: outcome.exitCode } : {}),
    ...(outcome.timedOut ? { timedOut: true } : {}),
    ...(outcome.background ? { background: true } : {}),
    ...(hidden ? { hidden } : {}),
    ...(meta ? { approvalOrigin: meta.origin } : {}),
    ...(meta?.effect ? { effect: meta.effect } : {}),
    ...(meta?.tier ? { tier: meta.tier } : {}),
    ...(meta?.note
      ? meta.origin === 'reviewer_denied'
        ? { reviewerReason: meta.note }
        : { approvalNote: meta.note }
      : {}),
    ...(meta?.grant ? { approvalGrant: meta.grant } : {}),
  };
}

/** Persisted markers (error, interrupted, model switch, …) replay as the live view showed them. */
function noticeItem(m: ConversationMessage): Item {
  const text = m.text || '';
  switch (m.kind) {
    case 'interrupted':
      return { kind: 'notice', tone: 'warn', text: 'Interrupted.' };
    case 'model_switch':
      return { kind: 'notice', tone: 'info', text: text || 'Model switched' };
    case 'compacted':
      return { kind: 'notice', tone: 'info', text: text || 'Context compacted' };
    case 'mcp_error':
      // Informational and not retriable: a retry cannot fix a server that failed to start.
      return mcpNoticeItem(m);
    case 'project_presence':
    case 'export_notice':
    case 'mode_switch':
      return { kind: 'notice', tone: 'info', text };
    case 'reviewer_paused':
      return {
        kind: 'notice',
        tone: 'info',
        text: text || 'Auto-approve paused for the rest of this turn.',
      };
    case 'mode_notice':
      return { kind: 'notice', tone: 'info', title: m.title || 'Auto-approve is on.', text };
    case 'truncated':
      return {
        kind: 'notice',
        tone: 'warn',
        text: text || 'Stopped: reply cut off at the output-token limit.',
        retriable: true,
      };
    default:
      return {
        kind: 'notice',
        tone: 'warn',
        text: 'Error: ' + (text || 'unknown'),
        retriable: true,
      };
  }
}

function mcpNoticeItem(m: ConversationMessage): Item {
  const text = typeof m.text === 'string' ? m.text : '';
  const server =
    (m.server && String(m.server)) || (text.match(/MCP server [“"]([^”"]+)[”"]/) || [])[1];
  if (!server)
    return { kind: 'notice', tone: 'warn', text: text || 'An MCP server failed to start' };
  // Older notices appended a plain-text Settings pointer; the action button replaces it.
  const detail = text.replace(/\s*—\s*see Settings ▸ Connectors\s*$/u, '');
  return {
    kind: 'notice',
    tone: 'warn',
    text: `MCP server “${server}” didn’t start — its tools are unavailable here`,
    server,
    detail: detail || undefined,
  };
}

export function userItemFromContent(content: unknown): Extract<Item, { kind: 'user' }> {
  if (typeof content === 'string') return { kind: 'user', text: content };
  if (!Array.isArray(content)) return { kind: 'user', text: '' };

  const text: string[] = [];
  const attachments: Attachment[] = [];
  for (const raw of content) {
    const part = asRecord(raw);
    if (!part) continue;
    if (part.type === 'text' && part.text) {
      text.push(String(part.text));
    } else if (part.type === 'image_url') {
      const url = asRecord(part.image_url)?.url;
      if (typeof url === 'string' && url.startsWith('data:image/')) {
        attachments.push({ kind: 'image', name: 'image', data_url: url });
      }
    }
  }
  return { kind: 'user', text: text.join('\n\n'), attachments };
}
