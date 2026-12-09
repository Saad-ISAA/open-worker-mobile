import type { OpenWorkerClient } from '@openworker-mobile/protocol';

export type Attendance = 'attended' | 'inbox' | 'auto';

/** Reads the session's attendance, falling back to the boolean older servers send. */
export function parseAttendance(r: { attendance?: unknown; unattended?: unknown }): Attendance {
  if (r.attendance === 'inbox' || r.attendance === 'auto' || r.attendance === 'attended')
    return r.attendance;
  return r.unattended === true ? 'inbox' : 'attended';
}

const path = (sessionId: string) => `/v1/sessions/${encodeURIComponent(sessionId)}/unattended`;

export async function getAttendance(
  client: OpenWorkerClient,
  sessionId: string,
): Promise<Attendance> {
  return parseAttendance(await client.get(path(sessionId)));
}

export function setAttendance(
  client: OpenWorkerClient,
  sessionId: string,
  value: Attendance,
): Promise<unknown> {
  return client.post(path(sessionId), { attendance: value });
}

/** The session banner's wording, or null when someone is watching. */
export function attendanceBanner(a: Attendance): { title: string; body: string } | null {
  if (a === 'inbox')
    return {
      title: 'Approvals go to the Inbox',
      body: 'This session is set to run while you’re away: its prompts wait in the Inbox.',
    };
  if (a === 'auto')
    return {
      title: 'Answering for you while you’re away',
      body: 'Questions get a safe default answer and requests are answered by rule.',
    };
  return null;
}
