/**
 * Workspaces the app itself created for new sessions, by session id. The session screen
 * takes its workspace only from here, never from route parameters: every route is also a
 * deep link, and a crafted link must not open a session rooted in an arbitrary folder on
 * the server.
 */
const created = new Map<string, string>();

export function rememberCreatedWorkspace(sessionId: string, workspace: string): void {
  created.set(sessionId, workspace);
}

export function createdWorkspace(sessionId: string): string | undefined {
  return created.get(sessionId);
}
