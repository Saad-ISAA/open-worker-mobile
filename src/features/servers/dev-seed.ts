import { serverStore } from './storage';

/**
 * Development only: with EXPO_PUBLIC_DEV_SEED_URL and EXPO_PUBLIC_DEV_SEED_TOKEN set when
 * Metro starts, a simulator with no saved server gets that one, so screens can be checked
 * without typing a token. Never runs in a release build.
 */
export async function seedDevServer(): Promise<void> {
  const url = process.env.EXPO_PUBLIC_DEV_SEED_URL;
  const token = process.env.EXPO_PUBLIC_DEV_SEED_TOKEN;
  if (!__DEV__ || !url || !token) return;
  const state = await serverStore.load();
  if (state.servers.length === 0) await serverStore.add({ name: 'Dev server', url, token });
}
