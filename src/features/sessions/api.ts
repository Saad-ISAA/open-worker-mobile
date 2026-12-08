import type { OpenWorkerClient, SessionInfo } from '@openworker-mobile/protocol';

const path = (id: string) => `/v1/sessions/${encodeURIComponent(id)}`;

export async function listSessions(client: OpenWorkerClient): Promise<SessionInfo[]> {
  const body = await client.get<{ sessions?: SessionInfo[] }>('/v1/sessions');
  return Array.isArray(body?.sessions) ? body.sessions : [];
}

/**
 * The server ignores a title sent together with pinned/archived, so each change is its own
 * call. Failures come back as `{ok:false, error}` on HTTP 200 and surface as ApiError.
 */
export function renameSession(client: OpenWorkerClient, id: string, title: string) {
  return client.patch(path(id), { title });
}

export function setPinned(client: OpenWorkerClient, id: string, pinned: boolean) {
  return client.patch(path(id), { pinned });
}

export function setArchived(client: OpenWorkerClient, id: string, archived: boolean) {
  return client.patch(path(id), { archived });
}

/** Irreversible: removes the session, its recordings, pending Inbox items and scratch folder. */
export function deleteSession(client: OpenWorkerClient, id: string) {
  return client.delete(path(id));
}
