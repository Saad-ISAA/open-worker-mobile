import {
  ApiError,
  SessionSocket,
  approvalMessage,
  initialTranscript,
  interruptMessage,
  questionResponseMessage,
  retryMessage,
  transcriptReducer,
  userMessage,
  type ApprovalDecision,
  type ClientFrame,
  type OpenWorkerClient,
  type SocketStatus,
} from '@openworker-mobile/protocol';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { nativeSocketFactory } from '@/features/servers/native-socket';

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

  const send = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return false;
      dispatch({ type: 'local_user', text: t });
      return sendFrame(userMessage(t));
    },
    [sendFrame],
  );

  const stop = useCallback(() => sendFrame(interruptMessage()), [sendFrame]);
  const retry = useCallback(() => sendFrame(retryMessage()), [sendFrame]);

  const answerApproval = useCallback(
    (index: number, decision: ApprovalDecision) => {
      if (sendFrame(approvalMessage(decision)))
        dispatch({ type: 'card_resolved', index, resolved: decision });
    },
    [sendFrame],
  );

  const answerQuestion = useCallback(
    (index: number, answer: string) => {
      if (sendFrame(questionResponseMessage(answer)))
        dispatch({ type: 'card_resolved', index, resolved: answer });
    },
    [sendFrame],
  );

  /** For the other gate cards: sends the given frame and marks the card answered. */
  const answerCard = useCallback(
    (index: number, frame: ClientFrame, resolved: string) => {
      if (sendFrame(frame)) dispatch({ type: 'card_resolved', index, resolved });
    },
    [sendFrame],
  );

  return {
    state,
    status,
    lastError,
    send,
    stop,
    retry,
    answerApproval,
    answerQuestion,
    answerCard,
  };
}

export function describeError(e: unknown): string {
  if (e instanceof ApiError) return e.serverMessage ?? e.message;
  return e instanceof Error ? e.message : 'Something went wrong.';
}
