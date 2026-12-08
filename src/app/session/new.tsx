import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { AppText, Banner, Button } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { rememberCreatedWorkspace } from '@/features/session/created-sessions';
import { describeError } from '@/features/session/use-session';
import { space } from '@/theme/tokens';

/** Session ids must match the server's pattern: letters, digits, "_", "." and "-", up to 64. */
function newSessionId(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Starts a session in a temporary folder on the server, like the desktop's "Temporary
 * folder" choice. Choosing a coworker and a project folder comes with the setup row.
 */
export default function NewSessionScreen() {
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    if (!client) return;
    setBusy(true);
    setError(null);
    try {
      const id = newSessionId();
      const temp = await client.post<{ ok: boolean; path: string }>('/v1/workspaces/temp', {
        session_id: id,
        git: true,
      });
      rememberCreatedWorkspace(id, temp.path);
      router.replace({
        pathname: '/session/[id]',
        params: { id, title: 'New session' },
      });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Stack.Screen options={{ title: 'New session' }} />
      <AppText variant="heading">Start a session</AppText>
      <AppText tone="muted">
        The session works in a new temporary folder on the server. You can save it as a project
        later.
      </AppText>
      {error ? <Banner tone="danger" title="Couldn't start the session" body={error} /> : null}
      <Button title="Start" onPress={start} loading={busy} disabled={!client} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg },
});
