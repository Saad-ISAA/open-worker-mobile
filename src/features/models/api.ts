import type { OpenWorkerClient } from '@openworker-mobile/protocol';

export interface ProviderField {
  key: string;
  label: string;
  secret?: boolean;
  required?: boolean;
  help?: string;
  placeholder?: string;
  default?: string;
  choices?: { value: string; label: string; desc?: string }[];
}

/** A row from GET /v1/providers. Secrets are never returned, only whether one is saved. */
export interface ProviderInfo {
  name: string;
  title: string;
  needs_key?: boolean;
  fields?: ProviderField[];
  recommended_model?: string;
  blurb?: string;
  auth?: string;
  kind?: string;
  configured?: boolean;
  values?: Record<string, string>;
  key_source?: 'store' | 'env' | string | null;
  key_set_at?: string | null;
  last_used_at?: string | null;
  is_custom?: boolean;
  alive?: boolean;
}

/** The parts of GET /v1/settings the models screens use. */
export interface ModelSettings {
  model: string;
  models: string[];
  model_labels: Record<string, string>;
  model_ready: boolean;
  any_model_ready: boolean;
}

export interface CatalogRow {
  id: string;
  model: string;
  label?: string;
  kind?: string;
  context?: number | null;
  tools?: boolean | null;
  recommended?: boolean;
  on_key?: boolean;
}

export interface Catalog {
  listing?: 'live' | 'none' | 'error';
  rows: CatalogRow[];
  error?: string | null;
}

export async function getProviders(client: OpenWorkerClient): Promise<ProviderInfo[]> {
  const r = await client.get<ProviderInfo[]>('/v1/providers');
  return Array.isArray(r) ? r : [];
}

export function getModelSettings(client: OpenWorkerClient): Promise<ModelSettings> {
  return client.get<ModelSettings>('/v1/settings');
}

/** A live, read-only check of the fields; nothing is saved. Allow time: the server calls the vendor. */
export function verifyProvider(
  client: OpenWorkerClient,
  name: string,
  fields: Record<string, string>,
) {
  return client.post<{ ok: boolean; error?: string; warning?: string }>(
    '/v1/providers/verify',
    { name, fields },
    { timeoutMs: 30_000, allowOkFalse: true },
  );
}

export function saveProvider(
  client: OpenWorkerClient,
  name: string,
  fields: Record<string, string>,
) {
  return client.post<{ ok: boolean; provider: string; recommended_model?: string }>(
    '/v1/providers',
    { name, fields },
    { timeoutMs: 30_000 },
  );
}

export function removeProvider(client: OpenWorkerClient, name: string) {
  return client.delete(`/v1/providers/${encodeURIComponent(name)}`);
}

export function getCatalog(
  client: OpenWorkerClient,
  name: string,
  refresh = false,
): Promise<Catalog> {
  return client.get<Catalog>(`/v1/providers/${encodeURIComponent(name)}/catalog`, {
    query: { refresh: refresh || undefined },
    timeoutMs: 30_000,
  });
}

export function addModel(client: OpenWorkerClient, model: string) {
  return client.post<ModelSettings & { ok: boolean }>('/v1/settings/models/add', { model });
}

export function removeModel(client: OpenWorkerClient, model: string) {
  return client.post<ModelSettings & { ok: boolean }>('/v1/settings/models/remove', { model });
}

export function setDefaultModel(client: OpenWorkerClient, model: string) {
  return client.post<ModelSettings & { ok: boolean }>('/v1/settings/default-model', { model });
}

export function modelLabel(settings: ModelSettings | undefined, model: string): string {
  return settings?.model_labels?.[model] ?? model;
}
