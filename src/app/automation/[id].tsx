import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';

import {
  AppText,
  Badge,
  Banner,
  Button,
  ErrorState,
  ListRow,
  Section,
  Skeleton,
} from '@/components/ui';
import {
  AutomationGoneError,
  deleteAutomation,
  formatWhen,
  getAutomation,
  markSeen,
  prepareRun,
  revokeRule,
  setEnabled,
  type AutomationRun,
} from '@/features/automations/api';
import { useActiveServer } from '@/features/servers/active-server';
import { rememberLaunch } from '@/features/session/created-sessions';
import { describeError } from '@/features/session/use-session';
import { usePolled } from '@/hooks/use-polled';
import { space } from '@/theme/tokens';

const RUN_TONE = { ok: 'ok', error: 'danger', skipped: 'neutral', running: 'accent' } as const;

function runSubtitle(r: AutomationRun): string {
  const parts = [
    r.trigger === 'manual' ? 'Run now' : r.trigger === 'catchup' ? 'Catch-up' : 'Scheduled',
  ];
  if (r.artifacts?.length)
    parts.push(`${r.artifacts.length} file${r.artifacts.length > 1 ? 's' : ''}`);
  if (r.duration_ms) parts.push(`${Math.round(r.duration_ms / 1000)} s`);
  if (r.health === 'failed' && r.status === 'ok') parts.push('said ok, but checks failed');
  if (r.error) parts.push(r.error);
  return parts.join(' · ');
}

export default function AutomationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(() => (client ? () => getAutomation(client, id) : null), [client, id]);
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, 5000);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // "New" pills are drawn against seen_runs_at as it was when the screen opened; the
  // server is told the runs were seen only after that first load.
  const marked = useRef(false);
  const [seenAt, setSeenAt] = useState<number | null>(null);
  useEffect(() => {
    if (!data || marked.current || !client) return;
    marked.current = true;
    const before = data.task.seen_runs_at ?? 0;
    // Record the baseline, then tell the server; both after the first load.
    void Promise.resolve().then(() => setSeenAt(before));
    markSeen(client, id).catch(() => {});
  }, [data, client, id]);

  if (error instanceof AutomationGoneError)
    return <ErrorState title="This automation no longer exists" onRetry={() => router.back()} />;
  if (loading && !data) return <Skeleton height={300} />;
  if (error && !data)
    return <ErrorState title="Couldn't load" body={describeError(error)} onRetry={refresh} />;
  if (!data || !client) return null;
  const { task, runs, failed_in_a_row } = data;

  const act = async (fn: () => Promise<unknown>) => {
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage(describeError(e));
    }
    await refresh();
  };

  const runNow = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await prepareRun(client, task.id);
      // The server prepared the run; the session screen sends its prompt and finalizes it.
      rememberLaunch(r.session_id, {
        workspace: r.workspace,
        agent: r.agent,
        prompt: r.prompt,
        run: { taskId: task.id, runId: r.run_id },
      });
      router.push({ pathname: '/session/[id]', params: { id: r.session_id, title: task.title } });
    } catch (e) {
      setMessage(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert(`Delete ${task.title}?`, 'Its schedule stops. Past run sessions stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteAutomation(client, task.id);
            router.back();
          } catch (e) {
            setMessage(describeError(e));
          }
        },
      },
    ]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <Stack.Screen options={{ title: task.title }} />
      {message ? <Banner tone="danger" title="That didn't work" body={message} /> : null}
      {failed_in_a_row && failed_in_a_row.count > 1 ? (
        <Banner
          tone="danger"
          title={`Failed ${failed_in_a_row.count} ${failed_in_a_row.count === 1 ? 'run' : 'runs'} in a row`}
          body={failed_in_a_row.last_error}
        />
      ) : null}

      <View style={styles.headRow}>
        <View style={styles.flex}>
          <AppText variant="ui" tone="muted">
            {task.enabled
              ? `Active${task.next_run ? `, next ${formatWhen(task.next_run)}` : ''} · ${task.schedule}`
              : 'Paused'}
          </AppText>
        </View>
        <Switch
          value={task.enabled}
          onValueChange={(on) => act(() => setEnabled(client, task.id, on))}
          accessibilityLabel={task.enabled ? 'Pause' : 'Resume'}
        />
      </View>

      <View style={styles.actions}>
        <Button title="▶ Run now" onPress={runNow} loading={busy} />
        <Button
          title="Edit"
          variant="secondary"
          onPress={() => router.push({ pathname: '/automation/edit', params: { id: task.id } })}
        />
        <Button title="Delete" variant="danger" onPress={remove} />
      </View>

      <Section title="Instructions">
        <View style={styles.instructions}>
          <AppText selectable>{task.instructions}</AppText>
        </View>
      </Section>

      {task.always_allowed?.length ? (
        <Section
          title="Allowed without asking"
          footer="Runs of this automation may do these without an approval card.">
          {task.always_allowed.map((rule, i) => (
            <ListRow
              key={rule.entry}
              title={rule.tool}
              subtitle={rule.target}
              last={i === (task.always_allowed?.length ?? 0) - 1}
              trailing={
                <Button
                  title="Revoke"
                  variant="plain"
                  onPress={() => act(() => revokeRule(client, task.id, rule.entry))}
                />
              }
            />
          ))}
        </Section>
      ) : null}

      <Section title="Runs">
        {runs.length === 0 ? (
          <ListRow title="No runs yet." last />
        ) : (
          runs.map((r, i) => {
            const isNew = seenAt !== null && r.started_at > seenAt;
            const tone = RUN_TONE[r.status as keyof typeof RUN_TONE] ?? 'neutral';
            return (
              <ListRow
                key={r.run_id}
                title={formatWhen(r.started_at)}
                subtitle={runSubtitle(r)}
                last={i === runs.length - 1}
                onPress={() => {
                  rememberLaunch(r.session_id, { workspace: task.workspace, agent: task.agent });
                  router.push({
                    pathname: '/session/[id]',
                    params: { id: r.session_id, title: task.title },
                  });
                }}
                trailing={
                  <View style={styles.badges}>
                    {isNew ? <Badge label="New" tone="accent" /> : null}
                    <Badge label={r.status} tone={tone} />
                  </View>
                }
              />
            );
          })
        )}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg },
  flex: { flex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  actions: { flexDirection: 'row', gap: space.sm },
  instructions: { padding: space.lg },
  badges: { flexDirection: 'row', gap: space.xs },
});
