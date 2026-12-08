import type { OpenWorkerClient } from '@openworker-mobile/protocol';

/** A coworker as the server's GET /v1/personas lists it (the fields the app uses). */
export interface Persona {
  id: string;
  name: string;
  tagline?: string;
  requires_folder?: boolean;
  enabled?: boolean;
  surfaced?: boolean;
  default?: boolean;
}

/** The coworkers a new session can start with: enabled and shown, default first. */
export function pickablePersonas(list: Persona[]): Persona[] {
  return list
    .filter((p) => p.enabled !== false && p.surfaced !== false)
    .sort((a, b) => Number(!!b.default) - Number(!!a.default));
}

/** The coworker picked before the user chooses: the server's default, else the first. */
export function defaultPersona(list: Persona[]): string | undefined {
  return (list.find((p) => p.default) ?? list[0])?.id;
}

/** "/root/projects/site" → "site", for a folder row's title. */
export function folderName(path: string): string {
  return path.replace(/\/+$/, '').split('/').pop() || path;
}

/** Session ids must match the server's pattern: letters, digits, "_", "." and "-", up to 64. */
export function newSessionId(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listPersonas(client: OpenWorkerClient): Promise<Persona[]> {
  const r = await client.get<{ personas?: Persona[] }>('/v1/personas');
  return pickablePersonas(r.personas ?? []);
}

export async function recentFolders(client: OpenWorkerClient): Promise<string[]> {
  const r = await client.get<{ workspaces?: string[] }>('/v1/workspaces/recent');
  return (r.workspaces ?? []).filter((w) => typeof w === 'string' && w.length > 0);
}
