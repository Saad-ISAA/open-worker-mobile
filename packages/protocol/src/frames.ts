// Client → server frames on /ws/session/{id}. The shapes follow the server's handler
// (coworker/server/app.py, the session WebSocket loop) and the desktop's builders in
// surfaces/gui/src/cardPayloads.ts (MIT License, Copyright (c) 2024 Andrew Ng).
//
// Local change: modes are whitelisted here. The server does not validate the `mode` of a
// plan answer, and "auto" is its legacy spelling of bypass-approvals, so the client must
// never forward a mode it did not choose itself.

import type { ApprovalDecision, Attachment } from './types';
import type { TeamMemberDecision } from './wire';

/** Server limits for a user message (app.py, attachments.py). */
export const MESSAGE_LIMITS = {
  textChars: 200_000,
  attachmentsBytes: 15_000_000,
  imageDataUrlChars: 12_000_000,
  pdfDataUrlChars: 15_000_000,
  textAttachmentChars: 200_000,
  /** Inbound frames: at most 30 per 10 s, each at most 16 MiB. */
  framesPerWindow: 30,
  frameWindowMs: 10_000,
  frameBytes: 16 * 1024 * 1024,
} as const;

/**
 * Session modes the app may switch to with `set_mode`. `dangerously-bypass-approvals` is
 * deliberately absent: the server accepts it only when started with a flag, and the app
 * never offers it.
 */
export const SELECTABLE_MODES = [
  'discuss',
  'plan',
  'interactive',
  'auto-approve',
  'bypass-approvals',
  'custom',
] as const;
export type SelectableMode = (typeof SELECTABLE_MODES)[number];

/**
 * The modes a plan answer may carry. "interactive" = approve and keep asking; "auto" =
 * the desktop's "Approve and run", which the server reads as bypass-approvals.
 */
export const PLAN_APPROVAL_MODES = ['interactive', 'auto'] as const;
export type PlanApprovalMode = (typeof PLAN_APPROVAL_MODES)[number];

export type ClientFrame =
  | {
      type: 'user_message';
      text: string;
      attachments?: Attachment[];
      /** The composer's current model, so the turn uses exactly what the person picked. */
      model?: string;
      /** Force-run a skill (the "/" pick); the server checks it against the session's skills. */
      skill?: string;
    }
  | { type: 'interrupt' }
  | { type: 'retry' }
  | { type: 'set_mode'; mode: SelectableMode }
  | { type: 'set_model'; model: string | null }
  | { type: 'approval'; decision: ApprovalDecision }
  | { type: 'allow_anyway'; name: string; arguments?: Record<string, unknown> }
  | { type: 'plan_response'; approved: boolean; mode?: PlanApprovalMode; feedback?: string }
  | {
      type: 'team_response';
      approved: boolean;
      feedback?: string;
      enable_chat?: boolean;
      members?: TeamMemberDecision[];
    }
  | { type: 'items_response'; approved: boolean; feedback?: string }
  | { type: 'connector_response'; approved: boolean }
  | { type: 'directory_response'; granted: boolean; path?: string; writable: boolean }
  | { type: 'tool_response'; approved: boolean }
  | { type: 'question_response'; answer: string };

export type ClientFrameType = ClientFrame['type'];
export type FrameOf<T extends ClientFrameType> = Extract<ClientFrame, { type: T }>;

export function userMessage(
  text: string,
  opts: { attachments?: Attachment[]; model?: string; skill?: string } = {},
): FrameOf<'user_message'> {
  return {
    type: 'user_message',
    text,
    ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    ...(opts.model ? { model: opts.model } : {}),
    ...(opts.skill ? { skill: opts.skill } : {}),
  };
}

export function interruptMessage(): FrameOf<'interrupt'> {
  return { type: 'interrupt' };
}

export function retryMessage(): FrameOf<'retry'> {
  return { type: 'retry' };
}

export function setModeMessage(mode: SelectableMode): FrameOf<'set_mode'> {
  if (!(SELECTABLE_MODES as readonly string[]).includes(mode)) {
    throw new Error(`Mode not allowed: ${String(mode)}`);
  }
  return { type: 'set_mode', mode };
}

/** `null` returns the session to the server's default model. */
export function setModelMessage(model: string | null): FrameOf<'set_model'> {
  return { type: 'set_model', model };
}

export function approvalMessage(decision: ApprovalDecision): FrameOf<'approval'> {
  return { type: 'approval', decision };
}

/** One-shot exact-action override for a reviewer-denied tool card; follow with a retry message. */
export function allowAnywayMessage(
  name: string,
  args?: Record<string, unknown>,
): FrameOf<'allow_anyway'> {
  return { type: 'allow_anyway', name, ...(args ? { arguments: args } : {}) };
}

export function planResponseMessage(
  approved: boolean,
  mode?: PlanApprovalMode,
  feedback?: string,
): FrameOf<'plan_response'> {
  if (mode !== undefined && !(PLAN_APPROVAL_MODES as readonly string[]).includes(mode)) {
    throw new Error(`Plan approval mode not allowed: ${String(mode)}`);
  }
  return {
    type: 'plan_response',
    approved,
    ...(mode ? { mode } : {}),
    ...(feedback ? { feedback } : {}),
  };
}

/** The person's per-worker decisions ride the response, by roster index. */
export function teamResponseMessage(
  approved: boolean,
  feedback?: string,
  enableChat?: boolean,
  members?: TeamMemberDecision[],
): FrameOf<'team_response'> {
  return {
    type: 'team_response',
    approved,
    ...(feedback ? { feedback } : {}),
    ...(enableChat !== undefined ? { enable_chat: enableChat } : {}),
    ...(members ? { members } : {}),
  };
}

export function connectorResponseMessage(approved: boolean): FrameOf<'connector_response'> {
  return { type: 'connector_response', approved };
}

export function itemsResponseMessage(
  approved: boolean,
  feedback?: string,
): FrameOf<'items_response'> {
  return { type: 'items_response', approved, ...(feedback ? { feedback } : {}) };
}

export function directoryResponseMessage(
  granted: boolean,
  path?: string,
  writable?: boolean,
): FrameOf<'directory_response'> {
  return { type: 'directory_response', granted, ...(path ? { path } : {}), writable: !!writable };
}

export function toolResponseMessage(approved: boolean): FrameOf<'tool_response'> {
  return { type: 'tool_response', approved };
}

export function questionResponseMessage(answer: string): FrameOf<'question_response'> {
  return { type: 'question_response', answer };
}
