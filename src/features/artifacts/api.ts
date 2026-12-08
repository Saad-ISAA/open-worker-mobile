import type { OpenWorkerClient } from '@openworker-mobile/protocol';

export type ArtifactKind =
  'markdown' | 'html' | 'image' | 'pdf' | 'sheet' | 'office' | 'csv' | 'code' | 'text';

/** A file the session produced, from GET /v1/sessions/{id}/artifacts (newest first, at most 80). */
export interface Artifact {
  /** Relative to the session's folder; pass it back to read the file. */
  path: string;
  /** The path on the server; it means nothing on the phone. */
  abs_path?: string;
  name: string;
  kind: ArtifactKind | string;
  size?: number;
  modified_at?: number | string;
}

export type ArtifactContent =
  | { ok: false; error: string }
  | { ok: true; kind: 'folder'; entries: { name: string; dir: boolean; size?: number }[] }
  | { ok: true; kind: 'office' }
  | { ok: true; kind: 'image' | 'pdf' | 'sheet'; data_url: string }
  | { ok: true; kind: string; content: string; truncated?: boolean };

const base = (sessionId: string) => `/v1/sessions/${encodeURIComponent(sessionId)}/artifacts`;

export async function listArtifacts(
  client: OpenWorkerClient,
  sessionId: string,
): Promise<Artifact[]> {
  const r = await client.get<{ artifacts?: Artifact[] }>(base(sessionId));
  return Array.isArray(r?.artifacts) ? r.artifacts : [];
}

/** Always HTTP 200; `ok:false` carries the reason (moved, too large, binary, …). */
export async function readArtifact(
  client: OpenWorkerClient,
  sessionId: string,
  path: string,
): Promise<ArtifactContent> {
  const r = await client.get<ArtifactContent & { error?: string }>(`${base(sessionId)}/read`, {
    query: { path },
    allowOkFalse: true,
    timeoutMs: 60_000,
  });
  if (!r || r.ok === false) {
    const err = (r as { error?: string })?.error ?? 'This file could not be read.';
    // The server's wording refers to a desktop "Reveal" button the phone does not have.
    return {
      ok: false,
      error: err.replace(/\s*—\s*use Reveal to open it/i, ' to preview on the phone'),
    };
  }
  return r;
}

export function formatSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const KIND_LABEL: Record<string, string> = {
  markdown: 'Doc',
  html: 'Web page',
  image: 'Image',
  pdf: 'PDF',
  sheet: 'Spreadsheet',
  office: 'Office file',
  csv: 'Table',
  code: 'Code',
  text: 'Text',
};
