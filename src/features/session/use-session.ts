import {
  ApiError,
  SessionSocket,
  approvalMessage,
  findPendingRow,
  initialTranscript,
  listPendingInbox,
  resolutionForFrame,
  resolveInboxItem,
  interruptMessage,
  questionResponseMessage,
  retryMessage,
  setModeMessage,
  setModelMessage,
  transcriptReducer,
  userMessage,
  type ApprovalDecision,
  type Attachment,
  type ClientFrame,
  type InboxItemKind,
  type Item,
  type OpenWorkerClient,
  type SelectableMode,
  type SocketStatus,
} from '@openworker-mobile/protocol';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { nativeSocketFactory } from '@/features/servers/native-socket';

import { visibleText } from './humanize';

export interface UseSessionOptions {
  client: OpenWorkerClient | null;
  sessionId: string;
  workspace?: string;
  agent?: string;
  /** Called when repeated handshake failures turn out to be a rejected token. */
  onTokenRejected?: () => void;
}

/**
 * One live session: the socket (with reconnect and resync), the transcript built from its
 * frames, and the actions the screen can take. The socket closes in the background, since
 * the server drops a socket that stops reading, and resyncs on return.
 */
export function useSession({
  client,
  sessionId,
  workspace,
  agent,
  onTokenRejected,
}: UseSessionOptions) {
  const [state, dispatch] = useReducer(transcriptReducer, initialTranscript);
  const [status, setStatus] = useState<SocketStatus>('idle');
  const [lastError, setLastError] = useState<string | null>(null);
  const socketRef = useRef<SessionSocket | null>(null);
  const tokenRejectedRef = useRef(onTokenRejected);

  useEffect(() => {
    tokenRejectedRef.current = onTokenRejected;
  }, [onTokenRejected]);

  useEffect(() => {
    if (!client) return;
    const socket = new SessionSocket({
      client,
      sessionId,
      workspace,
      agent,
      createSocket: nativeSocketFactory,
      handlers: {
        onFrame: (frame) => dispatch({ type: 'frame', frame }),
        onResynced: (snap) =>
          dispatch({
            type: 'resynced',
            messages: snap.messages,
            inbox: snap.inbox,
            running: snap.running,
          }),
        onStatus: (s) => {
          setStatus(s);
          if (s === 'failed' || s === 'refused') setLastError(socket.lastError);
          if (s === 'token_rejected') tokenRejectedRef.current?.();
        },
      },
    });
    socketRef.current = socket;
    socket.connect();

    // Whether approvals go to the Inbox (unattended) or are answered here.
    client
      .get<{ attendance?: string; unattended?: boolean }>(
        `/v1/sessions/${encodeURIComponent(sessionId)}/unattended`,
      )
      .then((r) => {
        const unattended = r?.attendance ? r.attendance !== 'attended' : !!r?.unattended;
        dispatch({ type: 'set_unattended', unattended });
      })
      .catch(() => {});

    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') socket.resume();
      else if (next === 'background') socket.pause();
    });
    return () => {
      sub.remove();
      socket.close();
      socketRef.current = null;
    };
  }, [client, sessionId, workspace, agent]);

  const sendFrame = useCallback((frame: ClientFrame) => {
    const socket = socketRef.current;
    if (!socket) return false;
    try {
      socket.send(frame);
      return true;
    } catch (e) {
      setLastError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }, []);

  /** Sends a message; a pinned skill alone (no text) is sendable, as on the desktop. */
  const send = useCallback(
    (text: string, skill?: string, attachments?: Attachment[]) => {
      const t = text.trim();
      if (!t && !skill && !attachments?.length) return false;
      // Show what the person would see on the desktop: "/skill text".
      dispatch({
        type: 'local_user',
        text: skill ? `/${skill}${t ? ` ${t}` : ''}` : t,
        ...(attachments?.length ? { attachments } : {}),
      });
      return sendFrame(userMessage(t, { skill, attachments }));
    },
    [sendFrame],
  );

  const stop = useCallback(() => sendFrame(interruptMessage()), [sendFrame]);
  const retry = useCallback(() => sendFrame(retryMessage()), [sendFrame]);
  /** Switch the session's model; the server confirms with `model_changed`. */
  const setModel = useCallback((model: string) => sendFrame(setModelMessage(model)), [sendFrame]);
  /** Switch the permission mode; the server confirms with a mode notice. */
  const setMode = useCallback(
    (mode: SelectableMode) => sendFrame(setModeMessage(mode)),
    [sendFrame],
  );

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  /**
   * Answers the card at `index`. The Inbox row for the prompt is resolved by id when it can
   * be found (first responder wins across devices, and it cannot answer a different prompt);
   * the socket frame is the fallback for a prompt without a row.
   */
  const answer = useCallback(
    async (index: number, frame: ClientFrame, resolved: string) => {
      const card = stateRef.current.items[index];
      const kind = card ? INBOX_KIND[card.kind] : undefined;
      const resolution = resolutionForFrame(frame);
      if (client && card && kind && resolution) {
        try {
          const rows = await listPendingInbox(client, { sessionId });
          const row = findPendingRow(rows, {
            kind,
            toolCallId: 'toolCallId' in card ? card.toolCallId : undefined,
            gate: card.kind === 'teamreq' ? 'team' : card.kind === 'itemsreq' ? 'items' : 'plan',
          });
          if (row) {
            // Once a resolve was attempted, never also send the socket frame: an unclear
            // reply must not turn into a second answer.
            try {
              const outcome = await resolveInboxItem(client, row, resolution);
              dispatch({
                type: 'card_resolved',
                index,
                resolved: outcome === 'already_answered' ? 'answered elsewhere' : resolved,
              });
            } catch (e) {
              setLastError(
                `The answer was not confirmed: ${describeError(e)}. Check the Inbox before trying again.`,
              );
            }
            return;
          }
        } catch {
          // Listing the Inbox failed before anything was answered: use the socket below.
        }
      }
      if (sendFrame(frame)) dispatch({ type: 'card_resolved', index, resolved });
    },
    [client, sessionId, sendFrame],
  );

  const answerApproval = useCallback(
    (index: number, decision: ApprovalDecision) =>
      void answer(index, approvalMessage(decision), decision),
    [answer],
  );

  const answerQuestion = useCallback(
    (index: number, text: string) => void answer(index, questionResponseMessage(text), text),
    [answer],
  );

  /** For the other gate cards: answers with the given frame and marks the card answered. */
  const answerCard = useCallback(
    (index: number, frame: ClientFrame, resolved: string) => void answer(index, frame, resolved),
    [answer],
  );

  return {
    state,
    status,
    lastError,
    send,
    stop,
    retry,
    setModel,
    setMode,
    answerApproval,
    answerQuestion,
    answerCard,
  };
}

/** Which Inbox row kind holds each card kind. */
const INBOX_KIND: Partial<Record<Item['kind'], InboxItemKind>> = {
  approval: 'approval',
  question: 'question',
  dirreq: 'directory',
  toolreq: 'tool',
  connreq: 'connector',
  planreq: 'plan',
  teamreq: 'plan',
  itemsreq: 'plan',
};

/** A readable error for the screen. Server text is escaped like any other server text. */
export function describeError(e: unknown): string {
  if (e instanceof ApiError) return visibleText(e.serverMessage ?? e.message);
  return e instanceof Error ? visibleText(e.message) : 'Something went wrong.';
}
