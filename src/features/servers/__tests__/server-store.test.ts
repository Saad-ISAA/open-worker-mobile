import { ServerStore, type KeyValueStorage, type SecretStorage } from '../server-store';

function memoryKv(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
    removeItem: async (k) => void data.delete(k),
  };
}

function memorySecrets(): SecretStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => void data.set(k, v),
    delete: async (k) => void data.delete(k),
  };
}

const TOKEN = 'a3f9c1d2e4b5a6978877665544332211';

describe('ServerStore', () => {
  it('keeps the token out of ordinary storage and records', async () => {
    const kv = memoryKv();
    const secrets = memorySecrets();
    const store = new ServerStore(kv, secrets);
    const rec = await store.add({ url: 'ow.example.com:8765/', token: ` ${TOKEN} ` });

    expect(rec).toMatchObject({
      name: 'ow.example.com:8765',
      url: 'http://ow.example.com:8765',
      lastOk: null,
    });
    expect(await store.getToken(rec.id)).toBe(TOKEN);
    for (const value of kv.data.values()) expect(value).not.toContain(TOKEN);
    expect(JSON.stringify(store.getState())).not.toContain(TOKEN);
    // The token plus the index of ids that own one.
    expect([...secrets.data.keys()].sort()).toEqual(
      [`ow.token.${rec.id}`, 'ow.token.index'].sort(),
    );
  });

  it('survives a restart (a new store over the same storage)', async () => {
    const kv = memoryKv();
    const secrets = memorySecrets();
    const first = new ServerStore(kv, secrets);
    const a = await first.add({ name: 'Home', url: 'https://a.example', token: TOKEN });
    const b = await first.add({ name: 'Work', url: 'https://b.example', token: 'b'.repeat(32) });
    await first.setActive(a.id);

    const second = new ServerStore(kv, secrets);
    const state = await second.load();
    expect(state.loaded).toBe(true);
    expect(state.servers.map((s) => s.name)).toEqual(['Home', 'Work']);
    expect(state.activeId).toBe(a.id);
    expect(await second.getToken(b.id)).toBe('b'.repeat(32));
  });

  it('remove deletes the token, picks another active server and runs remove hooks', async () => {
    const store = new ServerStore(memoryKv(), memorySecrets());
    const a = await store.add({ url: 'https://a.example', token: TOKEN });
    const b = await store.add({ url: 'https://b.example', token: TOKEN });
    expect(store.active?.id).toBe(b.id);

    const cleared: string[] = [];
    store.onRemove((id) => void cleared.push(id));
    await store.remove(b.id);

    expect(await store.getToken(b.id)).toBeNull();
    expect(store.active?.id).toBe(a.id);
    expect(cleared).toEqual([b.id]);

    await store.remove(a.id);
    expect(store.getState()).toMatchObject({ servers: [], activeId: null });
  });

  it('notifies subscribers when the active server changes', async () => {
    const store = new ServerStore(memoryKv(), memorySecrets());
    const a = await store.add({ url: 'https://a.example', token: TOKEN });
    await store.add({ url: 'https://b.example', token: TOKEN }, { activate: false });
    const seen: (string | null)[] = [];
    store.subscribe((s) => seen.push(s.activeId));
    expect(store.active?.id).toBe(a.id);
    const b = store.getState().servers[1];
    await store.setActive(b.id);
    expect(seen).toEqual([b.id]);
  });

  it('update resets lastOk when the address or token changes', async () => {
    const store = new ServerStore(memoryKv(), memorySecrets());
    const a = await store.add({ url: 'https://a.example', token: TOKEN });
    await store.markOk(a.id, new Date('2026-12-08T10:00:00Z'));
    expect(store.active?.lastOk).toBe('2026-12-08T10:00:00.000Z');

    await store.update(a.id, { name: 'Renamed' });
    expect(store.active).toMatchObject({ name: 'Renamed', lastOk: '2026-12-08T10:00:00.000Z' });

    await store.update(a.id, { token: 'c'.repeat(32) });
    expect(store.active?.lastOk).toBeNull();
    expect(await store.getToken(a.id)).toBe('c'.repeat(32));
  });

  it('rejects bad input', async () => {
    const store = new ServerStore(memoryKv(), memorySecrets());
    await expect(store.add({ url: '', token: TOKEN })).rejects.toThrow();
    await expect(store.add({ url: 'ftp://x', token: TOKEN })).rejects.toThrow();
    await expect(store.add({ url: 'https://a.example', token: '  ' })).rejects.toThrow();
    await expect(store.add({ url: 'https://a.example', token: 'abc def' })).rejects.toThrow();
    await expect(store.setActive('nope')).rejects.toThrow();
  });

  it('ignores corrupt saved data', async () => {
    const kv = memoryKv();
    kv.data.set('ow.servers.v1', '{not json');
    const state = await new ServerStore(kv, memorySecrets()).load();
    expect(state).toEqual({ servers: [], activeId: null, loaded: true });
  });

  it('deletes tokens left in the Keychain by a previous install', async () => {
    const kv = memoryKv();
    const secrets = memorySecrets();
    const before = new ServerStore(kv, secrets);
    const a = await before.add({ url: 'https://a.example', token: TOKEN });

    // Uninstall clears ordinary storage but (on iOS) keeps the Keychain.
    kv.data.clear();
    const after = new ServerStore(kv, secrets);
    await after.load();
    expect(await after.getToken(a.id)).toBeNull();
    expect(secrets.data.size).toBe(0);

    // A normal restart does not wipe anything.
    const b = await after.add({ url: 'https://b.example', token: TOKEN });
    await new ServerStore(kv, secrets).load();
    expect(await after.getToken(b.id)).toBe(TOKEN);
  });

  it('keeps consent for insecure transport per address', async () => {
    const store = new ServerStore(memoryKv(), memorySecrets());
    const a = await store.add({ url: 'http://ow.example.com', token: TOKEN, allowInsecure: true });
    expect(a.allowInsecure).toBe(true);
    await store.update(a.id, { name: 'Renamed' });
    expect(store.active?.allowInsecure).toBe(true);
    await store.update(a.id, { url: 'http://other.example.com' });
    expect(store.active?.allowInsecure).toBeUndefined();
  });
});
