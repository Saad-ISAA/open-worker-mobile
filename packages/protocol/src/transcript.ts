// The live transcript of one session, as a pure reducer over server frames.
//
// Adapted from the frame handling in OpenWorker's surfaces/gui/src/App.tsx and
// gateReconciliation.ts (MIT License, Copyright (c) 2024 Andrew Ng). See ../UPSTREAM.md.
// The desktop keeps this in React state spread over a component; here it is one function
// so it can be tested frame by frame.

import {
  approvalItemFromPayload,
  connectorItemFromPayload,
  directoryItemFromPayload,
  itemFromInbox,
  planItemFromPayload,
  questionItemFromPayload,
  teamItemFromPayload,
  toolItemFromPayload,
  workItemsItemFromPayload,
} from './cardPayloads';
import { itemsFromMessages } from './itemsFromMessages';
import type { Attachment, ContextInfo, Item, WsEvent } from './types';
import type { ConversationMessage, InboxItem, MessageSource } from './wire';

export interface SessionFacts {
  agent?: string;
  model?: string;
  mode?: string;
  workspace?: string | null;
  tempWorkspace?: boolean;
  branch?: string | null;
  context?: ContextInfo;
}

export interface TranscriptState {
  items: Item[];
  /** Assistant text streaming in for the current answer. */
  streaming: string;
  /** Model reasoning streaming in for the current answer. */
  reasoning: string;
  /** A turn is in flight: show Stop instead of Send. */
  running: boolean;
  /** The engine is summarizing older context. */
  compacting: boolean;
  /** A sandbox is being prepared (provider name), before `ready`. */
  preparingSandbox: string | null;
  facts: SessionFacts;
  /**
   * Approvals go to the Inbox instead of inline cards (the session is unattended). The
   * Inbox shows them; the transcript does not duplicate them.
   */
  unattended: boolean;
  /** Tool calls whose gate already finished, so a late proposal is not shown again. */
  finishedCalls: string[];
}

export const initialTranscript: TranscriptState = {
  items: [],
  streaming: '',
  reasoning: '',
  running: false,
  compacting: false,
  preparingSandbox: null,
  facts: {},
  unattended: false,
  finishedCalls: [],
};

export type TranscriptAction =
  | { type: 'frame'; frame: WsEvent }
  | { type: 'resynced'; messages: ConversationMessage[]; inbox: InboxItem[]; running?: boolean }
  /** The person sent a message: show it at once (the server echoes it in turn_start). */
  | { type: 'local_user'; text: string; attachments?: Attachment[]; now?: number }
  /** An inline card was answered here; mark it so it renders as resolved. */
  | { type: 'card_resolved'; index: number; resolved: string }
  | { type: 'set_unattended'; unattended: boolean };

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const nowSeconds = () => Date.now() / 1000;

const CARD_KINDS = new Set<Item['kind']>([
  'approval',
  'dirreq',
  'toolreq',
  'planreq',
  'teamreq',
  'connreq',
  'itemsreq',
  'question',
]);

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/** Flush a partly streamed answer into the transcript (on error or interrupt). */
function flushStream(s: TranscriptState): TranscriptState {
  if (!s.streaming && !s.reasoning) return s;
  return {
    ...s,
    streaming: '',
    reasoning: '',
    items: [
      ...s.items,
      {
        kind: 'assistant',
        text: s.streaming,
        ts: nowSeconds(),
        ...(s.reasoning ? { reasoning: s.reasoning } : {}),
      },
    ],
  };
}

function notice(s: TranscriptState, item: Extract<Item, { kind: 'notice' }>): TranscriptState {
  return { ...s, items: [...s.items, item] };
}

/** Marks the most recent pending tool row (by call id, else by name) with its outcome. */
export function updateLastTool(items: Item[], d: Data): Item[] {
  const callId = str(d.tool_call_id);
  let at = -1;
  if (callId)
    at = items.findIndex((it) => it.kind === 'tool' && it.callId === callId && it.status === '…');
  if (at < 0)
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.kind === 'tool' && it.name === d.name && it.status === '…') {
        at = i;
        break;
      }
    }
  if (at < 0) return items;
  const it = items[at] as Extract<Item, { kind: 'tool' }>;
  const copy = [...items];
  copy[at] = {
    ...it,
    status: str(d.status) ?? 'ok',
    preview: str(d.result_preview) ?? str(d.reason),
    ...(d.display?.hidden_by_filters ? { hidden: Number(d.display.hidden_by_filters) } : {}),
    ...(d.standing_rule ? { standingRule: String(d.standing_rule) } : {}),
    ...(d.reviewer_reason ? { reviewerReason: String(d.reviewer_reason) } : {}),
    ...(d.allow_anyway ? { allowAnyway: true } : {}),
    ...(d.approval_origin ? { approvalOrigin: String(d.approval_origin) } : {}),
    ...(d.approval_note ? { approvalNote: String(d.approval_note) } : {}),
    ...(callId ? { callId } : {}),
    ...(d.approval_effect ? { effect: String(d.approval_effect) } : {}),
    ...(d.approval_tier ? { tier: String(d.approval_tier) } : {}),
    ...('exit_code' in d ? { exitCode: typeof d.exit_code === 'number' ? d.exit_code : null } : {}),
    ...(d.timed_out ? { timedOut: true } : {}),
    ...(d.background ? { background: true } : {}),
  };
  return copy;
}

/** A gate whose tool finished (answered here, in the Inbox, or elsewhere) leaves the transcript. */
export function retireFinishedGate(items: Item[], name: string, toolCallId?: string): Item[] {
  if (!toolCallId) return items;
  const kind =
    name === 'propose_team' ? 'teamreq' : name === 'propose_work_items' ? 'itemsreq' : null;
  const remaining = items.filter(
    (item) =>
      !(
        ((kind && item.kind === kind) || (item.kind === 'approval' && item.name === name)) &&
        'toolCallId' in item &&
        item.toolCallId === toolCallId
      ),
  );
  return remaining.length === items.length ? items : remaining;
}

function addCard(s: TranscriptState, d: Data, card: Item): TranscriptState {
  if (s.unattended && card.kind !== 'question') return s;
  const callId = str(d.tool_call_id);
  if (callId && s.finishedCalls.includes(callId)) return s;
  return { ...s, items: [...s.items, card] };
}

function applyFrame(s: TranscriptState, frame: WsEvent): TranscriptState {
  const d: Data = frame.data && typeof frame.data === 'object' ? (frame.data as Data) : {};
  // Any engine event after `compacting` means the summary finished.
  if (frame.type !== 'compacting' && s.compacting) s = { ...s, compacting: false };

  switch (frame.type) {
    case 'sandbox_preparing':
      return { ...s, preparingSandbox: str(d.provider) || 'sandbox' };
    case 'sandbox_ready':
      return { ...s, preparingSandbox: null };
    case 'workspace_changed':
      return {
        ...s,
        facts: {
          ...s.facts,
          ...(d.workspace ? { workspace: String(d.workspace) } : {}),
          ...(typeof d.branch === 'string' ? { branch: d.branch } : {}),
        },
      };
    case 'ready':
      return {
        ...s,
        preparingSandbox: null,
        // Server truth on a live turn: a reconnect mid-turn never sees turn_start.
        running: typeof d.running === 'boolean' ? d.running : s.running,
        facts: {
          ...s.facts,
          ...(d.agent ? { agent: String(d.agent) } : {}),
          ...(d.model ? { model: String(d.model) } : {}),
          ...(d.mode ? { mode: String(d.mode) } : {}),
          ...(d.workspace ? { workspace: String(d.workspace) } : {}),
          ...(typeof d.temp_workspace === 'boolean' ? { tempWorkspace: d.temp_workspace } : {}),
          ...(typeof d.branch === 'string' ? { branch: d.branch || null } : {}),
          ...(d.context ? { context: d.context as ContextInfo } : {}),
        },
      };
    case 'turn_start': {
      let next: TranscriptState = { ...s, running: true, streaming: '', reasoning: '' };
      // Turns started elsewhere (a channel message, a self-wake) have no local echo yet.
      if (d.source?.connector) {
        const src = d.source as MessageSource;
        const last = next.items[next.items.length - 1];
        if (!(
          last &&
          last.kind === 'connector' &&
          last.source.ts === src.ts &&
          last.source.text === src.text
        ))
          next = { ...next, items: [...next.items, { kind: 'connector', source: src }] };
      } else if (typeof d.input === 'string' && d.input) {
        const shown = (typeof d.display === 'string' && d.display) || d.input;
        let i = next.items.length - 1;
        while (i >= 0 && next.items[i].kind === 'notice') i--;
        const last = next.items[i];
        if (!(last && last.kind === 'user' && last.text === shown))
          next = {
            ...next,
            items: [...next.items, { kind: 'user', text: shown, ts: nowSeconds() }],
          };
      }
      return next;
    }
    case 'assistant_delta':
      return { ...s, streaming: s.streaming + (str(d.text) ?? '') };
    case 'reasoning_delta':
      return { ...s, reasoning: s.reasoning + (str(d.text) ?? '') };
    case 'assistant_message': {
      const reasoning = str(d.reasoning) || s.reasoning;
      const text = str(d.text) ?? '';
      return {
        ...s,
        streaming: '',
        reasoning: '',
        facts: d.context ? { ...s.facts, context: d.context as ContextInfo } : s.facts,
        items:
          text || reasoning
            ? [
                ...s.items,
                { kind: 'assistant', text, ts: nowSeconds(), ...(reasoning ? { reasoning } : {}) },
              ]
            : s.items,
      };
    }
    case 'tool_proposed':
      return {
        ...s,
        items: [
          ...s.items,
          {
            kind: 'tool',
            id: str(d.tool_call_id) ?? `t${s.items.length}`,
            name: str(d.name) ?? '',
            args: d.arguments,
            status: '…',
            ...(d.tool_call_id ? { callId: String(d.tool_call_id) } : {}),
          },
        ],
      };
    case 'permission_required':
      return addCard(s, d, approvalItemFromPayload(d));
    case 'directory_requested':
      return addCard(s, d, directoryItemFromPayload(d));
    case 'tool_requested':
      return addCard(s, d, toolItemFromPayload(d));
    case 'plan_proposed':
      return addCard(s, d, planItemFromPayload(d));
    case 'team_proposed':
      return addCard(s, d, teamItemFromPayload(d));
    case 'connector_requested':
      return addCard(s, d, connectorItemFromPayload(d));
    case 'items_proposed':
      return addCard(s, d, workItemsItemFromPayload(d));
    case 'question_requested':
      return addCard(s, d, questionItemFromPayload(d));
    case 'tool_finished': {
      const callId = str(d.tool_call_id);
      let items = retireFinishedGate(s.items, str(d.name) ?? '', callId);
      if (d.display?.team_created?.team_id) {
        const c = d.display.team_created;
        items = [
          ...items,
          {
            kind: 'teamcreated',
            teamId: String(c.team_id),
            workers: c.workers || [],
            ts: nowSeconds(),
          },
        ];
      }
      items = updateLastTool(items, d);
      if (d.reviewer_paused)
        items = [...items, { kind: 'notice', tone: 'info', text: String(d.reviewer_paused) }];
      return {
        ...s,
        items,
        finishedCalls: callId ? [...s.finishedCalls, callId] : s.finishedCalls,
      };
    }
    case 'turn_end':
      if (d.status === 'max_iterations_exceeded')
        return notice(s, { kind: 'notice', tone: 'warn', text: 'Stopped after too many steps.' });
      if (d.status === 'truncated')
        return notice(s, {
          kind: 'notice',
          tone: 'warn',
          text: str(d.text) || 'Stopped: reply cut off at the output-token limit.',
        });
      return s;
    case 'export_notice':
      return notice(s, { kind: 'notice', tone: 'info', text: str(d.text) ?? '' });
    case 'mode_notice':
      return notice(
        { ...s, facts: d.mode ? { ...s.facts, mode: String(d.mode) } : s.facts },
        {
          kind: 'notice',
          tone: 'info',
          ...(d.title ? { title: String(d.title) } : {}),
          text: str(d.text) ?? '',
        },
      );
    case 'model_changed':
      return notice(
        { ...s, facts: d.model ? { ...s.facts, model: String(d.model) } : s.facts },
        { kind: 'notice', tone: 'info', text: str(d.text) || 'Model switched' },
      );
    case 'memory_saved':
      return {
        ...s,
        items: [
          ...s.items,
          {
            kind: 'memory',
            id: Number(d.id),
            text: String(d.summary || d.content || ''),
            ...(d.previous ? { previous: String(d.previous) } : {}),
          },
        ],
      };
    case 'continuation':
      return notice(s, {
        kind: 'notice',
        tone: 'info',
        text: str(d.text) || 'Continuing the reply…',
      });
    case 'compacting':
      return { ...s, compacting: true };
    case 'compacted':
      return notice(s, { kind: 'notice', tone: 'info', text: str(d.text) || 'Context compacted' });
    case 'interrupted':
      return notice(flushStream(s), { kind: 'notice', tone: 'warn', text: 'Interrupted.' });
    case 'error':
      return notice(
        { ...flushStream(s), preparingSandbox: null },
        {
          kind: 'notice',
          tone: 'warn',
          text: `Error: ${str(d.error) || 'unknown'}`,
          retriable: true,
        },
      );
    case 'input_rejected':
      return notice(s, {
        kind: 'notice',
        tone: 'warn',
        text: str(d.error) || 'The server did not accept that message.',
      });
    case 'turn_done':
      return { ...flushStream(s), running: false };
    default:
      return s;
  }
}

export function transcriptReducer(s: TranscriptState, action: TranscriptAction): TranscriptState {
  switch (action.type) {
    case 'frame':
      return applyFrame(s, action.frame);
    case 'resynced': {
      // The server has no replay: rebuild from the stored transcript, then put back the
      // session's pending prompts (inline ones the person can still answer here).
      const items = itemsFromMessages(action.messages);
      const known = new Set(
        items.map((i) => ('toolCallId' in i ? i.toolCallId : undefined)).filter(Boolean),
      );
      const pending = action.inbox
        .filter((i) => i.state === 'pending' && !(i.tool_call_id && known.has(i.tool_call_id)))
        .filter((i) => !s.unattended || i.kind === 'question')
        .map(itemFromInbox)
        .filter((i): i is Item => i !== null);
      return {
        ...s,
        items: [...items, ...pending],
        streaming: '',
        reasoning: '',
        running: action.running ?? s.running,
      };
    }
    case 'local_user':
      return {
        ...s,
        items: [
          ...s.items,
          {
            kind: 'user',
            text: action.text,
            ts: (action.now ?? Date.now()) / 1000,
            ...(action.attachments?.length ? { attachments: action.attachments } : {}),
          },
        ],
      };
    case 'card_resolved': {
      const items = [...s.items];
      const it = items[action.index];
      if (!it || !CARD_KINDS.has(it.kind)) return s;
      items[action.index] = { ...it, resolved: action.resolved } as Item;
      return { ...s, items };
    }
    case 'set_unattended':
      // Becoming unattended moves open prompts to the Inbox: drop their inline cards.
      return {
        ...s,
        unattended: action.unattended,
        items: action.unattended
          ? s.items.filter(
              (i) =>
                !(
                  CARD_KINDS.has(i.kind) &&
                  i.kind !== 'question' &&
                  !('resolved' in i && i.resolved)
                ),
            )
          : s.items,
      };
  }
}
