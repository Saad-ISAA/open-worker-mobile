/**
 * Sessions the app itself set up, by session id: the workspace and coworker the server
 * gave it, and for an automation's "Run now" the prompt to send and the run to finalize.
 *
 * The session screen takes these only from here, never from route parameters: every route
 * is also a deep link, and a crafted link must not open a session rooted in an arbitrary
 * folder on the server or send a prompt on the person's behalf.
 */
export interface SessionLaunch {
  workspace?: string;
  agent?: string;
  /** Sent once, when the session's socket is first ready. */
  prompt?: string;
  /** A manual automation run to finalize when its first turn ends. */
  run?: { taskId: string; runId: string };
}

const launches = new Map<string, SessionLaunch>();

export function rememberLaunch(sessionId: string, launch: SessionLaunch): void {
  launches.set(sessionId, launch);
}

export function rememberCreatedWorkspace(sessionId: string, workspace: string): void {
  launches.set(sessionId, { ...launches.get(sessionId), workspace });
}

export function createdWorkspace(sessionId: string): string | undefined {
  return launches.get(sessionId)?.workspace;
}

export function launchFor(sessionId: string): SessionLaunch | undefined {
  return launches.get(sessionId);
}

/** Returns the pending prompt once; later calls get nothing. */
export function takePendingPrompt(sessionId: string): string | undefined {
  const l = launches.get(sessionId);
  if (!l?.prompt) return undefined;
  launches.set(sessionId, { ...l, prompt: undefined });
  return l.prompt;
}

/** Returns the run to finalize once. */
export function takeRunToFinalize(
  sessionId: string,
): { taskId: string; runId: string } | undefined {
  const l = launches.get(sessionId);
  if (!l?.run) return undefined;
  launches.set(sessionId, { ...l, run: undefined });
  return l.run;
}

const drafts = new Map<string, string>();

/**
 * Text another screen wants in this session's composer (for example "make PDF copies"
 * from the Files screen). It is only placed in the box; the person reviews and sends it.
 */
export function offerDraft(sessionId: string, text: string): void {
  drafts.set(sessionId, text);
}

/** Returns the offered draft once. */
export function takeDraft(sessionId: string): string | undefined {
  const d = drafts.get(sessionId);
  drafts.delete(sessionId);
  return d;
}
