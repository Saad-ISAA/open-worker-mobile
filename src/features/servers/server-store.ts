import { normalizeServerUrl } from '@openworker-mobile/protocol';

/**
 * Saved OpenWorker servers.
 *
 * Server records go in ordinary key-value storage. The access token is the server's only
 * password (whoever holds it can run tools on the server), so it goes only in the secret
 * store (iOS Keychain / Android Keystore), keyed by server id. It is never part of a
 * record, never logged and never returned by `list()`.
 */

export interface ServerRecord {
  id: string;
  name: string;
  /** Normalized origin, e.g. `https://ow.example.com`. */
  url: string;
  /** ISO time the server was added. */
  addedAt: string;
  /** ISO time of the last successful authenticated request, or null. */
  lastOk: string | null;
  /**
   * The person agreed to send the token over plain http on a public network to this
   * address. Without it the app never attaches the token to such an address. Cleared when
   * the address changes.
   */
  allowInsecure?: boolean;
}

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface SecretStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface ServerStoreState {
  servers: ServerRecord[];
  activeId: string | null;
  /** False until saved servers have been read from storage. */
  loaded: boolean;
}

export interface NewServer {
  name?: string;
  url: string;
  token: string;
  allowInsecure?: boolean;
}

const RECORDS_KEY = 'ow.servers.v1';
const ACTIVE_KEY = 'ow.servers.active.v1';
// Secure-store keys may contain only letters, digits, ".", "-" and "_".
const tokenKey = (id: string) => `ow.token.${id}`;
// The secret store cannot be enumerated, and iOS keeps Keychain items after the app is
// uninstalled. So the ids that own a token are listed in the secret store too, and the
// first launch after a fresh install (no install marker in ordinary storage, which
// uninstall does clear) deletes every token left behind.
const TOKEN_INDEX_KEY = 'ow.token.index';
const INSTALL_MARKER_KEY = 'ow.installed.v1';

function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function defaultName(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function cleanToken(token: string): string {
  const t = token.trim();
  if (!t) throw new Error('Access token is empty');
  // The token travels as an HTTP header and a WebSocket subprotocol: both reject
  // whitespace and control characters, so refuse them here with a clear message.
  if (/[\s\u0000-\u001f\u007f]/.test(t))
    throw new Error('Access token contains spaces or control characters');
  return t;
}

type Listener = (state: ServerStoreState) => void;
type RemoveHook = (serverId: string) => void | Promise<void>;

export class ServerStore {
  private state: ServerStoreState = { servers: [], activeId: null, loaded: false };
  private listeners = new Set<Listener>();
  private removeHooks = new Set<RemoveHook>();

  constructor(
    private readonly kv: KeyValueStorage,
    private readonly secrets: SecretStorage,
  ) {}

  /** Reads saved servers. Safe to call more than once. */
  async load(): Promise<ServerStoreState> {
    if (this.state.loaded) return this.state;
    if (!(await this.kv.getItem(INSTALL_MARKER_KEY))) {
      await this.wipeOrphanTokens();
      await this.kv.setItem(INSTALL_MARKER_KEY, new Date().toISOString());
    }
    const [raw, active] = await Promise.all([
      this.kv.getItem(RECORDS_KEY),
      this.kv.getItem(ACTIVE_KEY),
    ]);
    let servers: ServerRecord[] = [];
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) servers = parsed.filter(isRecord);
      } catch {
        servers = [];
      }
    }
    const activeId =
      active && servers.some((s) => s.id === active) ? active : (servers[0]?.id ?? null);
    this.set({ servers, activeId, loaded: true });
    return this.state;
  }

  getState(): ServerStoreState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Called with a server id when it is removed, so callers can drop its caches. */
  onRemove(hook: RemoveHook): () => void {
    this.removeHooks.add(hook);
    return () => this.removeHooks.delete(hook);
  }

  get active(): ServerRecord | null {
    return this.state.servers.find((s) => s.id === this.state.activeId) ?? null;
  }

  async add(input: NewServer, opts: { activate?: boolean } = {}): Promise<ServerRecord> {
    await this.load();
    const url = normalizeServerUrl(input.url);
    const token = cleanToken(input.token);
    const record: ServerRecord = {
      id: newId(),
      name: input.name?.trim() || defaultName(url),
      url,
      addedAt: new Date().toISOString(),
      lastOk: null,
      ...(input.allowInsecure ? { allowInsecure: true } : {}),
    };
    // Token first: a record without its token is useless, a token without a record is
    // removed on the next `remove`/`prune`.
    await this.secrets.set(tokenKey(record.id), token);
    await this.indexToken(record.id, true);
    const servers = [...this.state.servers, record];
    const activeId =
      opts.activate !== false || !this.state.activeId ? record.id : this.state.activeId;
    await this.persist({ servers, activeId, loaded: true });
    return record;
  }

  async update(
    id: string,
    patch: { name?: string; url?: string; token?: string; allowInsecure?: boolean },
  ): Promise<ServerRecord> {
    await this.load();
    const current = this.require(id);
    if (patch.token !== undefined) await this.secrets.set(tokenKey(id), cleanToken(patch.token));
    const urlChanged = patch.url !== undefined && normalizeServerUrl(patch.url) !== current.url;
    const next: ServerRecord = {
      ...current,
      ...(patch.name !== undefined ? { name: patch.name.trim() || defaultName(current.url) } : {}),
      ...(patch.url !== undefined ? { url: normalizeServerUrl(patch.url) } : {}),
      // A new address or token has not been proven yet.
      ...(patch.url !== undefined || patch.token !== undefined ? { lastOk: null } : {}),
    };
    // Consent belongs to one address: a new address needs it again.
    if (patch.allowInsecure !== undefined) next.allowInsecure = patch.allowInsecure || undefined;
    else if (urlChanged) delete next.allowInsecure;
    await this.persist({
      ...this.state,
      servers: this.state.servers.map((s) => (s.id === id ? next : s)),
    });
    return next;
  }

  /** Deletes the record, its token and (through `onRemove` hooks) its cached data. */
  async remove(id: string): Promise<void> {
    await this.load();
    this.require(id);
    await this.secrets.delete(tokenKey(id));
    await this.indexToken(id, false);
    const servers = this.state.servers.filter((s) => s.id !== id);
    const activeId = this.state.activeId === id ? (servers[0]?.id ?? null) : this.state.activeId;
    await this.persist({ servers, activeId, loaded: true });
    for (const hook of this.removeHooks) await hook(id);
  }

  async setActive(id: string): Promise<void> {
    await this.load();
    this.require(id);
    if (this.state.activeId === id) return;
    await this.persist({ ...this.state, activeId: id });
  }

  async markOk(id: string, at: Date = new Date()): Promise<void> {
    await this.load();
    if (!this.state.servers.some((s) => s.id === id)) return;
    await this.persist({
      ...this.state,
      servers: this.state.servers.map((s) =>
        s.id === id ? { ...s, lastOk: at.toISOString() } : s,
      ),
    });
  }

  /** The token for a saved server. Keep the result in memory only. */
  async getToken(id: string): Promise<string | null> {
    return this.secrets.get(tokenKey(id));
  }

  private async readTokenIndex(): Promise<string[]> {
    try {
      const parsed: unknown = JSON.parse((await this.secrets.get(TOKEN_INDEX_KEY)) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private async indexToken(id: string, present: boolean): Promise<void> {
    const ids = new Set(await this.readTokenIndex());
    if (present) ids.add(id);
    else ids.delete(id);
    await this.secrets.set(TOKEN_INDEX_KEY, JSON.stringify([...ids]));
  }

  private async wipeOrphanTokens(): Promise<void> {
    for (const id of await this.readTokenIndex()) await this.secrets.delete(tokenKey(id));
    await this.secrets.delete(TOKEN_INDEX_KEY);
  }

  private require(id: string): ServerRecord {
    const found = this.state.servers.find((s) => s.id === id);
    if (!found) throw new Error('Unknown server');
    return found;
  }

  private async persist(next: ServerStoreState): Promise<void> {
    await this.kv.setItem(RECORDS_KEY, JSON.stringify(next.servers));
    if (next.activeId) await this.kv.setItem(ACTIVE_KEY, next.activeId);
    else await this.kv.removeItem(ACTIVE_KEY);
    this.set(next);
  }

  private set(next: ServerStoreState) {
    this.state = next;
    for (const l of this.listeners) l(next);
  }
}

function isRecord(value: unknown): value is ServerRecord {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && typeof v.url === 'string' && typeof v.name === 'string';
}
