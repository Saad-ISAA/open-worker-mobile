// Development-only connectivity spike. Runs a fixed matrix against one or more server
// addresses and shows the results: REST with and without the token, the WebSocket
// handshake with React Native's default Origin and with the loopback Origin, a token the
// server cannot match, and a full session socket (ready + resync).
//
// Start Metro with:
//   EXPO_PUBLIC_SPIKE_HOSTS=http://192.168.1.10:8765,http://127.0.0.1:8765 \
//   EXPO_PUBLIC_SPIKE_TOKEN="$(cat path/to/token)" npx expo start
// then open <metro url>/--/dev-spike. Nothing here ships in a release build.

import {
  NATIVE_WS_ORIGIN,
  SessionSocket,
  createClient,
  type OpenWorkerClient,
  type SocketLike,
} from '@openworker-mobile/protocol';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/theme/theme-provider';
import { fonts } from '@/theme/tokens';

type Row = { host: string; check: string; result: string; pass: boolean | null };

const HOSTS = (process.env.EXPO_PUBLIC_SPIKE_HOSTS ?? '').split(',').filter(Boolean);
const TOKEN = process.env.EXPO_PUBLIC_SPIKE_TOKEN ?? '';
// Plain addresses probed with fetch only (for transport-security checks), e.g. http://example.com.
const PROBES = (process.env.EXPO_PUBLIC_SPIKE_PROBES ?? '').split(',').filter(Boolean);

// React Native's WebSocket takes a non-standard third argument with headers.
type RNWebSocketCtor = new (
  url: string,
  protocols?: string[],
  options?: { headers?: Record<string, string> },
) => SocketLike & { protocol?: string };
const RNWebSocket = WebSocket as unknown as RNWebSocketCtor;

function handshake(url: string, protocols: string[], headers?: Record<string, string>) {
  return new Promise<string>((resolve) => {
    const ws = headers
      ? new RNWebSocket(url, protocols, { headers })
      : new RNWebSocket(url, protocols);
    const timer = setTimeout(() => {
      ws.close();
      resolve('timeout');
    }, 8000);
    ws.onopen = () => {
      clearTimeout(timer);
      const proto = ws.protocol;
      ws.close();
      resolve(`open (protocol=${proto || '-'})`);
    };
    ws.onclose = (ev) => {
      clearTimeout(timer);
      resolve(`closed ${ev.code}${ev.reason ? ` ${ev.reason}` : ''}`);
    };
    ws.onerror = () => {};
  });
}

async function sessionFlow(client: OpenWorkerClient): Promise<string> {
  const sessionId = `mobile-spike-${Date.now().toString(36)}`;
  const temp = await client.post<{ path: string }>('/v1/workspaces/temp', {
    session_id: sessionId,
    git: false,
  });
  return new Promise<string>((resolve) => {
    const timer = setTimeout(() => {
      socket.close();
      resolve('timeout');
    }, 20000);
    const socket = new SessionSocket({
      client,
      sessionId,
      workspace: temp.path,
      createSocket: (u, p, h) => new RNWebSocket(u, p, { headers: h }),
      handlers: {
        onResynced: (s) => {
          clearTimeout(timer);
          socket.close();
          client.delete(`/v1/sessions/${sessionId}`).catch(() => {});
          resolve(`ready + resync (messages=${s.messages.length}, inbox=${s.inbox.length})`);
        },
        onStatus: (st) => {
          if (st === 'refused' || st === 'token_rejected' || st === 'failed') {
            clearTimeout(timer);
            resolve(`${st}: ${socket.lastError ?? ''}`);
          }
        },
      },
    });
    socket.connect();
  });
}

async function runHost(host: string, push: (row: Row) => void) {
  const add = (check: string, result: string, pass: boolean | null) =>
    push({ host, check, result, pass });
  const client = createClient({ baseUrl: host, token: TOKEN, timeoutMs: 10_000 });
  const wrong = createClient({ baseUrl: host, token: 'f'.repeat(32), timeoutMs: 10_000 });
  const events = `${client.wsBase()}/ws/events`;

  try {
    const h = await client.get<{ status?: string }>('/v1/health');
    add('GET /v1/health', JSON.stringify(h), h?.status === 'ok');
  } catch (e) {
    add('GET /v1/health', String((e as Error).message), false);
  }
  try {
    const s = await client.get<{ sessions: unknown[] }>('/v1/sessions');
    add('GET /v1/sessions (token)', `${s.sessions.length} sessions`, true);
  } catch (e) {
    add('GET /v1/sessions (token)', String((e as Error).message), false);
  }
  try {
    await wrong.get('/v1/sessions');
    add('GET /v1/sessions (wrong token)', 'accepted', false);
  } catch (e) {
    add('GET /v1/sessions (wrong token)', String((e as Error).message), true);
  }

  const plain = await handshake(events, ['openworker', TOKEN]);
  add('WS /ws/events, default Origin', plain, null);
  const fixed = await handshake(events, ['openworker', TOKEN], { origin: NATIVE_WS_ORIGIN });
  add('WS /ws/events, Origin http://localhost', fixed, fixed.startsWith('open'));
  const atToken = await handshake(events, ['openworker', `${TOKEN}@`], {
    origin: NATIVE_WS_ORIGIN,
  });
  add("WS token with '@'", atToken, !atToken.startsWith('open'));
  const badToken = await handshake(events, ['openworker', 'f'.repeat(32)], {
    origin: NATIVE_WS_ORIGIN,
  });
  add('WS wrong token', badToken, !badToken.startsWith('open'));

  try {
    const flow = await sessionFlow(client);
    add('SessionSocket full flow', flow, flow.startsWith('ready'));
  } catch (e) {
    add('SessionSocket full flow', String((e as Error).message), false);
  }
}

export default function DevSpike() {
  const { colors: c } = useAppTheme();
  const theme = {
    background: c.canvas,
    text: c.ink,
    textSecondary: c.muted,
    backgroundSelected: c.line,
  };
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!__DEV__ || ((!TOKEN || HOSTS.length === 0) && PROBES.length === 0)) return;
    let cancelled = false;
    (async () => {
      for (const host of TOKEN ? HOSTS : []) {
        await runHost(host, (row) => {
          if (cancelled) return;
          // One line per check in the Metro log, for the record. Never the token.
          console.log(`[spike] ${row.host} | ${row.check} | ${row.result}`);
          setRows((r) => [...r, row]);
        });
      }
      for (const probe of PROBES) {
        let result: string;
        try {
          const res = await fetch(probe);
          result = `HTTP ${res.status}`;
        } catch (e) {
          result = `failed: ${String((e as Error).message)}`;
        }
        if (cancelled) return;
        const row = { host: probe, check: 'fetch (transport security)', result, pass: null };
        console.log(`[spike] ${row.host} | ${row.check} | ${row.result}`);
        setRows((r) => [...r, row]);
      }
      if (!cancelled) {
        console.log('[spike] done');
        setDone(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!__DEV__) return null;
  return (
    <ScrollView contentContainerStyle={styles.page} style={{ backgroundColor: theme.background }}>
      <Text style={[styles.title, { color: theme.text }]}>Connectivity spike</Text>
      {!TOKEN || HOSTS.length === 0 ? (
        <Text style={{ color: theme.textSecondary }}>
          Set EXPO_PUBLIC_SPIKE_HOSTS and EXPO_PUBLIC_SPIKE_TOKEN when starting Metro.
        </Text>
      ) : null}
      {rows.map((r, i) => (
        <View key={i} style={[styles.row, { borderColor: theme.backgroundSelected }]}>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {r.pass === null ? '•' : r.pass ? 'PASS' : 'FAIL'} {r.host}
          </Text>
          <Text style={{ color: theme.text }}>{r.check}</Text>
          <Text style={[styles.mono, { color: theme.textSecondary }]}>{r.result}</Text>
        </View>
      ))}
      {done ? <Text style={{ color: theme.text }}>Done.</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, paddingTop: 64, gap: 8 },
  title: { fontSize: 22, fontWeight: '600', marginBottom: 8 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 6, gap: 2 },
  meta: { fontSize: 12 },
  mono: { fontFamily: fonts.mono, fontSize: 12 },
});
