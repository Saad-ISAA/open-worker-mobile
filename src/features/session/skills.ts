import type { OpenWorkerClient } from '@openworker-mobile/protocol';

export interface SessionSkill {
  name: string;
  description?: string;
  scope?: 'global' | 'project' | 'coworker' | string;
  enabled: boolean;
}

/** The skills this session can force-run (the composer's "/" menu on the desktop). */
export async function getSessionSkills(
  client: OpenWorkerClient,
  sessionId: string,
  workspace?: string | null,
): Promise<SessionSkill[]> {
  const r = await client.get<{ skills?: SessionSkill[] }>(
    `/v1/sessions/${encodeURIComponent(sessionId)}/skills`,
    { query: { workspace: workspace || undefined } },
  );
  return Array.isArray(r?.skills) ? r.skills : [];
}

/** Case-insensitive match on the name and description, enabled skills only. */
export function filterSkills(skills: SessionSkill[], query: string): SessionSkill[] {
  const q = query.trim().toLowerCase();
  return skills
    .filter((s) => s.enabled)
    .filter(
      (s) =>
        !q || s.name.toLowerCase().includes(q) || (s.description ?? '').toLowerCase().includes(q),
    );
}

/**
 * The desktop's "/" shortcut: a message that starts with "/" and has no space yet opens the
 * picker filtered by what follows the slash.
 */
export function slashQuery(draft: string): string | null {
  return /^\/\S*$/.test(draft) ? draft.slice(1) : null;
}
