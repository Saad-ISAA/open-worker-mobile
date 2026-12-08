// Adapted from OpenWorker surfaces/gui/src/types.ts and proposals.ts
// (MIT License, Copyright (c) 2024 Andrew Ng). See ../UPSTREAM.md for the upstream
// commit and the list of local changes.
//
// Local changes: `any` became `unknown` at the public boundary; types that upstream
// imported from React components (Escalation) or api.ts (MessageSource) are defined
// in this package instead.

import type { MessageSource } from './wire';

/** Every frame type the server sends on `/ws/session/{id}` (coworker/events.py plus app.py). */
export type EventType =
  | 'ready'
  // Observability: batched recording events for the Steps panel ({events: [...]}).
  | 'step'
  | 'inbound'
  | 'turn_start'
  | 'assistant_delta'
  | 'reasoning_delta'
  | 'assistant_message'
  | 'tool_proposed'
  | 'permission_required'
  | 'directory_requested'
  | 'tool_requested'
  | 'connector_requested'
  | 'question_requested'
  | 'plan_proposed'
  | 'team_proposed'
  | 'items_proposed'
  | 'tool_started'
  | 'tool_finished'
  | 'iteration_end'
  | 'turn_summary'
  | 'turn_end'
  | 'error'
  | 'input_rejected'
  | 'interrupted'
  | 'model_changed'
  | 'mode_notice'
  | 'export_notice'
  | 'memory_saved'
  | 'agent_task'
  | 'workspace_changed'
  | 'compacting'
  | 'compacted'
  | 'continuation'
  | 'turn_done'
  // A socket connect that has to build a sandbox first says so on the socket itself.
  | 'sandbox_preparing'
  | 'sandbox_ready';

/** A frame from the server. `data` is event-specific and validated by its consumer. */
export interface WsEvent {
  type: EventType;
  data: unknown;
}

export interface PlanStepView {
  kind: string;
  target: string;
  destination?: string;
  note?: string;
  risky: boolean;
}

/**
 * Answers to a `permission_required` card. `always_task` persists to the owning
 * automation's task record and is offered only on automation-run approval cards.
 * `always_trust` is durable per-MCP-tool trust; `this_run` covers the exact tool for the
 * rest of the current answer only.
 */
export type ApprovalDecision =
  | 'once'
  | 'deny'
  | 'always_tool'
  | 'always_command'
  | 'always_domain'
  | 'always_site'
  | 'always_task'
  | 'always_trust'
  | 'this_run'
  | 'readonly_session';

export interface TodoItem {
  content: string;
  status: 'pending' | 'in_progress' | 'done';
}

/** Per-round-trip token counts attached to assistant messages and `assistant_message`. */
export interface TurnUsage {
  model?: string | null;
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
}

/** Per-session accumulation keyed by model id; `context` is the latest prompt-side total. */
export interface SessionUsage {
  byModel: Record<string, TurnUsage>;
  context: number;
}

/**
 * Context window occupancy from `ready` and each `assistant_message`. The breakdown is a
 * server-side estimate; `window` is null when the model's window is unknown.
 */
export interface ContextInfo {
  window: number | null;
  used: number;
  estimated: boolean;
  breakdown: { system: number; tools: number; messages: number };
  compaction?: { created_at?: number; messages?: number; trimmed?: boolean };
}

/** A row from `GET /v1/sessions`. */
export interface SessionInfo {
  session_id: string;
  title?: string;
  workspace: string;
  agent: string;
  model: string;
  mode: string;
  updated_at: string | null;
  messages: number;
  pinned?: boolean;
  archived?: boolean;
  /** Inbox items awaiting this session. */
  attention?: number;
  /** working = in-flight turn; sleeping = a self-wake is pending; idle = neither. */
  liveness?: 'working' | 'sleeping' | 'idle';
  /** Warnings in turns whose Issues have not been opened. */
  issues_unseen?: number;
  /** When sleeping: the next timer fire (ISO). */
  sleeping_until?: string | null;
  /** Channels this session listens to. */
  subscriptions?: string[];
  /** Set when a platform mention spawned the session, e.g. "slack" + "#general · T0ABCD". */
  origin?: string;
  origin_label?: string;
  /** Set client-side when the row came from a joined machine. */
  machine?: string;
  machine_name?: string;
  machine_offline?: boolean;
  usage?: Record<string, TurnUsage & { turns?: number }>;
  team?: {
    role?: 'lead' | 'worker' | string;
    team_id?: string;
    lead_session?: string;
    actor?: string;
    current_item?: string;
    status?: string;
    chat_enabled?: boolean;
    chat_unread?: number;
  };
}

/** Attachments (images, PDFs, text files) sent with a user message. */
export interface Attachment {
  kind: 'image' | 'text' | 'pdf';
  name: string;
  mime?: string;
  /** Images and PDFs. */
  data_url?: string;
  /** Text files. */
  text?: string;
}

/** Why an approval card reached a person rather than being auto-approved. */
export interface Escalation {
  kind: 'reviewer_unsure' | 'human_required' | 'reviewer_unavailable' | 'reviewer_asks';
  reason: string;
}

export interface ProposalGroup {
  id: string;
  title: string;
  summary: string;
}

export interface ExternalActions {
  status: 'none' | 'planned' | 'undetermined';
  actions: string[];
  exclusions: string[];
  explanation: string;
}

export interface ProposalTask {
  key?: string;
  title: string;
  criteria: string;
  description?: string;
  activity?: string;
  workstream?: string;
  depends_on?: string[];
  verifies?: string[];
}

/** A worker on a staffing (`team_proposed`) card. */
export interface TeamProposalMember {
  persona: string;
  group?: string;
  item_ids?: number[];
  name?: string;
  model?: string;
  reason?: string;
  connectors?: string[];
  connector_reasons?: Record<string, string>;
  approval_guidance?: string;
  /** The model this worker will run on if the person changes nothing. */
  resolved_model?: string;
  /** Set when none of the persona's recommended models can run on the machine. */
  model_warning?: string;
}

/**
 * Transcript items. `ts` is unix seconds (absent on sessions saved before the server
 * stamped messages). `mid` is the server's message id.
 */
export type Item =
  | { kind: 'user'; text: string; attachments?: Attachment[]; ts?: number; mid?: string }
  /** A connector-delivered inbound message (Slack and others), rendered as a card. */
  | { kind: 'connector'; source: MessageSource }
  | {
      kind: 'teamcreated';
      teamId: string;
      workers: { actor: string; persona: string }[];
      ts?: number;
    }
  | { kind: 'assistant'; text: string; ts?: number; reasoning?: string; mid?: string }
  | {
      kind: 'tool';
      id: string;
      name: string;
      args: unknown;
      status: string;
      preview?: string;
      /** Results the user's privacy filters removed before the agent saw them. */
      hidden?: number;
      /** The task-scoped rule that auto-allowed this call ("tool → target"). */
      standingRule?: string;
      /** An Auto-Approve reviewer deny: the full reason, shown to the user only. */
      reviewerReason?: string;
      allowAnyway?: boolean;
      /** Why the call ran without a card: "reviewer" or "bypass". */
      approvalOrigin?: string;
      approvalNote?: string;
      approvalGrant?: string;
      callId?: string;
      effect?: string;
      tier?: string;
      exitCode?: number | null;
      timedOut?: boolean;
      background?: boolean;
    }
  | {
      kind: 'approval';
      toolCallId?: string;
      name: string;
      args: unknown;
      reason: string;
      category?: string;
      /** The exact target a standing rule could pin (server-computed). */
      standingTarget?: string;
      /** web_search only: the live configured provider name. */
      searchProvider?: string;
      /** web_fetch only: the service the page is read through, when configured. */
      fetchProvider?: string;
      /** The host the sandbox's allowed-sites wall stopped. */
      siteWall?: string;
      /** The agent asked for sites its commands cannot reach. */
      networkRequest?: {
        reason: string;
        evidence: boolean;
        hosts: { host: string; blockedSecondsAgo: number | null }[];
      };
      /** Set when the action would run a file the agent itself created or downloaded. */
      provenance?: string;
      reviewerUnsure?: string;
      escalation?: Escalation;
      /** This shell command only reads locally; the card may offer "Allow read-only commands". */
      readonlyOk?: boolean;
      /** decide_worker_call only: the worker's waiting call this decision answers. */
      workerCall?: {
        worker?: string;
        tool: string;
        arguments?: unknown;
        reason?: string;
        state?: string;
        resolution?: string | null;
      };
      /** Where an MCP call goes, from the user's own config. */
      mcpDestination?: { transport: string; host?: string };
      resolved?: ApprovalDecision;
    }
  | {
      kind: 'dirreq';
      reason: string;
      path?: string;
      writable?: boolean;
      /** The folder becomes the session's workspace. */
      primary?: boolean;
      resolved?: 'granted' | 'denied';
    }
  | {
      kind: 'toolreq';
      tool: string;
      reason: string;
      installable?: boolean;
      version?: string;
      summary?: string;
      source?: string;
      resolved?: 'installed' | 'skipped';
    }
  | {
      kind: 'planreq';
      plan: string;
      /** A plan proposed in auto-approve lists its steps and marks the risky ones. */
      steps?: PlanStepView[];
      autoApprove?: boolean;
      resolved?: 'approved' | 'rejected';
    }
  | {
      /** The staffing gate: a lead proposes its worker roster. */
      kind: 'teamreq';
      title?: string;
      summary?: string;
      groups?: ProposalGroup[];
      planned_items?: {
        id: number;
        title: string;
        final_acceptance?: { id: number; title: string; owner: 'lead' | 'assigned_worker' };
      }[];
      toolCallId?: string;
      members: TeamProposalMember[];
      enable_chat?: boolean;
      note?: string;
      model_options?: Record<string, string[]>;
      runnable_models?: { id: string; label: string }[];
      lead_model?: string;
      offer?: Record<string, string[]>;
      other_connected?: string[];
      lead_mode?: string;
      resolved?: 'approved' | 'rejected';
    }
  | {
      /** "connect" = connect a service; "grant" = a lead gives a worker a connector. */
      kind: 'connreq';
      request: 'connect' | 'grant';
      connector: string;
      worker?: string;
      reason: string;
      resolved?: 'approved' | 'declined';
    }
  | {
      /** The decomposition gate: a lead proposes work items; approval creates them. */
      kind: 'itemsreq';
      title?: string;
      summary?: string;
      targets?: string[];
      external_actions?: ExternalActions;
      activities?: ProposalGroup[];
      workstreams?: ProposalGroup[];
      final_acceptance?: { item_key: string; owner: 'lead' | 'assigned_worker' };
      toolCallId?: string;
      items: ProposalTask[];
      note?: string;
      resolved?: 'approved' | 'rejected';
    }
  | {
      /** A live ask_user prompt. */
      kind: 'question';
      question: string;
      options?: QuestionOption[];
      allow_text?: boolean;
      multi?: boolean;
      header?: string;
      questions?: GroupedQuestion[];
      resolved?: string;
    }
  | {
      kind: 'notice';
      tone: 'info' | 'warn';
      text: string;
      retriable?: boolean;
      /** Switches the one-line notice to a block with a heading. */
      title?: string;
      /** mcp_error notices: the failing server's name and the full error. */
      server?: string;
      detail?: string;
    }
  /** A memory save notice. `previous` is set when an existing memory was edited. */
  | { kind: 'memory'; id: number; text: string; previous?: string; undone?: boolean };

export type ItemKind = Item['kind'];
export type ItemOf<K extends ItemKind> = Extract<Item, { kind: K }>;

/**
 * An ask_user option: a plain string, or a rich object. `label` is the answer value,
 * `preview` is monospace text shown beside the options.
 */
export type QuestionOption =
  string | { label: string; description?: string; recommended?: boolean; preview?: string };

/** One step of a grouped ask_user call (up to 4). Answers are keyed by header, else question. */
export interface GroupedQuestion {
  question: string;
  header?: string;
  options?: QuestionOption[];
  allow_text?: boolean;
  multi?: boolean;
}
