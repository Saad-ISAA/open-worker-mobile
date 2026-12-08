import { useEffect, useSyncExternalStore } from 'react';

import type { ServerStoreState } from './server-store';
import { serverStore } from './storage';

/** Saved servers and the active one. Loads the store on first use. */
export function useServers(): ServerStoreState {
  const state = useSyncExternalStore(
    (listener) => serverStore.subscribe(listener),
    () => serverStore.getState(),
  );
  useEffect(() => {
    serverStore.load().catch(() => {});
  }, []);
  return state;
}
