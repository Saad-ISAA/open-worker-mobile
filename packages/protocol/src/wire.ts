// Adapted from OpenWorker surfaces/gui/src/api.ts (MIT License, Copyright (c) 2024
// Andrew Ng). Only the REST payload types the transcript and the cards need are here;
// the fetch functions are replaced by this package's own client. See ../UPSTREAM.md.
//
// Local changes: `any` became `unknown`; ConversationMessage names the role-specific
// fields that itemsFromMessages reads instead of an open `[key: string]: any`.

import type { GroupedQuestion, QuestionOption, TurnUsage } from './types';

/** A board-wake digest row (connector === "board"). */
export interface BoardWakeRow {
  kind: 'assigned' | 'claimed' | 'moved' | 'filed' | 'comment' | 'chat' | 'waiting' | string;
  item?: number | null;
  title?: string;
  actor?: string;
  to?: string;
  from?: string;
  assignee?: string;
  refs?: string[];
  note?: string;
  /** `waiting` only: a worker is waiting on the lead's decision for this tool call. */
  tool?: string;
  prompt_id?: string;
}

/** A structured connector-delivered inbound message, attached to the user message it framed. */
export interface MessageSource {
  /** Platform id, e.g. "slack". */
  connector: string;
  kind: 'channel' | 'dm';
  channel_id: string;
  channel_name: string;
  sender_id: string;
  sender_name: string;
  /** Epoch seconds. */
  ts: number;
  /** The raw message text. */
  text: string;
  board?: { rows: BoardWakeRow[]; check_in?: boolean };
}

/** An OpenAI-style tool call on an assistant message. */
export interface ToolCall {
  id: string;
  type?: string;
  function?: { name?: string; arguments?: string };
}

/** A transcript message from `GET /v1/sessions/{id}/messages`. */
export interface ConversationMessage {
  role: 'user' | 'assistant' | 'tool' | 'system' | 'notice' | string;
  /** A string, or an array of content parts (text, image_url). */
  content?: unknown;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  /** Connector sidecar on a user message. */
  source?: MessageSource;
  usage?: TurnUsage;
  /** Unix seconds. */
  ts?: number;
  /** The server's message id. */
  mid?: string;
  reasoning?: string;
  /**
   * Display-only sidecar. On a user message: the literal line the user typed (string).
   * On a tool message: metadata the agent never saw (object).
   */
  _display?: unknown;
  /** Notice messages: the notice kind, its text and (mode_notice) title, (mcp_error) server. */
  kind?: string;
  text?: string;
  title?: string;
  server?: string;
  [key: string]: unknown;
}

export type InboxItemKind =
  'approval' | 'question' | 'notification' | 'directory' | 'plan' | 'tool' | 'connector';

/** A row from `GET /v1/inbox`. */
export interface InboxItem {
  id: string;
  tool_call_id?: string;
  session_id: string;
  kind: InboxItemKind;
  title: string;
  body: string;
  state: 'pending' | 'resolved';
  resolution: string | null;
  inbox: string;
  created_at: string;
  resolved_at: string | null;
  visibility?: 'inline' | 'inbox';
  options?: QuestionOption[];
  allow_text?: boolean;
  multi?: boolean;
  header?: string;
  questions?: GroupedQuestion[];
  /** Kind-specific payload (directory: {path, writable, primary}; parked gates: `gate`; …). */
  data?: Record<string, unknown>;
  session_title?: string;
  session_agent?: string | null;
  session_workspace?: string | null;
  session_exists?: boolean;
  /** Set client-side when the item came from a joined machine's inbox. */
  machine?: string;
  machine_name?: string;
}

/** The person's per-worker decision on a staffing card, by roster index. */
export interface TeamMemberDecision {
  persona: string;
  name?: string;
  connectors: string[];
  approval_guidance?: string;
  /** Sent only when the card offered a model picker. */
  model?: string;
}
