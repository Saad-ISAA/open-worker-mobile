import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

export interface Polled<T> {
  data: T | undefined;
  error: unknown;
  /** True until the first answer (or failure) for the current fetcher. */
  loading: boolean;
  /** True while a pull-to-refresh is running. */
  refreshing: boolean;
  refresh(): Promise<void>;
}

type Fetcher<T> = () => Promise<T>;

interface Result<T> {
  /** The fetcher this result belongs to: a new fetcher (another server) starts empty. */
  owner: Fetcher<T>;
  data?: T;
  error: unknown;
}

/**
 * Fetches now, then every `intervalMs` while the screen is focused and the app is in the
 * foreground (the server has no push, so screens poll like the desktop does). Keeps the
 * last data when a poll fails (stale while error). Pass `null` as the fetcher to pause.
 */
export function usePolled<T>(fetcher: Fetcher<T> | null, intervalMs: number): Polled<T> {
  const [result, setResult] = useState<Result<T> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const fetcherRef = useRef(fetcher);
  const inFlight = useRef<Fetcher<T> | null>(null);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  const run = useCallback(async () => {
    const f = fetcherRef.current;
    if (!f || inFlight.current === f) return;
    inFlight.current = f;
    try {
      const data = await f();
      if (fetcherRef.current === f) setResult({ owner: f, data, error: null });
    } catch (error) {
      if (fetcherRef.current === f)
        setResult((prev) => ({ owner: f, data: prev?.owner === f ? prev.data : undefined, error }));
    } finally {
      if (inFlight.current === f) inFlight.current = null;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setInterval> | null = null;
      const start = () => {
        if (!timer) timer = setInterval(() => void run(), intervalMs);
      };
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = null;
      };
      void run();
      if (AppState.currentState === 'active') start();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          void run();
          start();
        } else {
          stop();
        }
      });
      return () => {
        stop();
        sub.remove();
      };
      // A new fetcher restarts polling straight away.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [run, intervalMs, fetcher]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await run();
    } finally {
      setRefreshing(false);
    }
  }, [run]);

  const current = result && fetcher && result.owner === fetcher ? result : null;
  return {
    data: current?.data,
    error: current?.error ?? null,
    loading: !!fetcher && !current,
    refreshing,
    refresh,
  };
}
