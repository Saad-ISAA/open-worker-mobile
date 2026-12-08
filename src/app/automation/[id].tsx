import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import { Icon } from '@/components/icon';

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
import { runDetails, runHeadline, runStatusTone } from '@/features/automations/run-format';
import { useActiveServer } from '@/features/servers/active-server';
import { rememberLaunch } from '@/features/session/created-sessions';
import { describeError } from '@/features/session/use-session';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

function RunRow({
  run,
  isNew,
  last,
  onPress,
}: {
  run: AutomationRun;
  isNew: boolean;
  last: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  const details = runDetails(run);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${formatWhen(run.started_at)}, ${run.status}${isNew ? ', new' : ''}. Open run`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.run,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      <View style={styles.runText}>
        <View style={styles.runHead}>
          {isNew ? <Badge label="New" tone="accent" /> : null}
          <AppText numberOfLines={1} style={styles.runWhen}>
            {formatWhen(run.started_at)}
          </AppText>
          <Badge label={run.status} tone={runStatusTone(run.status)} />
        </View>
        <AppText variant="meta" tone="muted" numberOfLines={1}>
          {[runHeadline(run), details].filter(Boolean).join(' · ')}
        </AppText>
        {run.error ? (
          <AppText variant="meta" tone="danger" numberOfLines={2}>
            {run.error}
          </AppText>
        ) : run.result_text ? (
          <AppText variant="meta" tone="faint" numberOfLines={2}>
            {run.result_text}
          </AppText>
        ) : null}
      </View>
      <Icon name="chevronRight" size={14} color={colors.faint} />
    </Pressable>
  );
}

export default function AutomationDetailScreen() {
  const { colors } = useAppTheme();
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

  const header = (
    <Stack.Screen
      options={{
        title: '',
        headerShadowVisible: false,
        headerLeft: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to automations"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/automations'))}
            style={styles.headerButton}>
            <Icon name="back" size={20} color={colors.ink} />
          </Pressable>
        ),
      }}
    />
  );

  if (error instanceof AutomationGoneError)
    return (
      <>
        {header}
        <ErrorState title="This automation no longer exists" onRetry={() => router.back()} />
      </>
    );
  if (loading && !data)
    return (
      <View style={styles.page}>
        {header}
        <Skeleton height={56} />
        <Skeleton height={160} />
      </View>
    );
  if (error && !data)
    return (
      <>
        {header}
        <ErrorState title="Couldn't load" body={describeError(error)} onRetry={refresh} />
      </>
    );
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

  const failed = failed_in_a_row && failed_in_a_row.count > 1 ? failed_in_a_row : null;

  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {header}
      {message ? <Banner tone="danger" title="That didn't work" body={message} /> : null}

      <View style={styles.hero}>
        <AppText variant="title" accessibilityRole="header">
          {task.title}
        </AppText>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.dot,
              { backgroundColor: task.enabled ? colors.okDot : colors.lineStrong },
            ]}
          />
          <AppText variant="ui" tone="muted" style={styles.flex}>
            {task.enabled
              ? `Active${task.next_run ? ` · next ${formatWhen(task.next_run)}` : ''}`
              : 'Paused'}
            {'\n'}
            {task.schedule}
          </AppText>
          <Switch
            value={task.enabled}
            onValueChange={(on) => act(() => setEnabled(client, task.id, on))}
            accessibilityLabel={task.enabled ? 'Pause' : 'Resume'}
          />
        </View>
        <View style={styles.actions}>
          <Button title="Run now" onPress={runNow} loading={busy} style={styles.flex} />
          <Button
            title="Edit"
            variant="secondary"
            style={styles.flex}
            onPress={() => router.push({ pathname: '/automation/edit', params: { id: task.id } })}
          />
        </View>
      </View>

      <View style={styles.block}>
        <AppText variant="label" tone="faint">
          Instructions
        </AppText>
        <View style={[styles.instructions, { backgroundColor: colors.paper }]}>
          <AppText selectable>{task.instructions}</AppText>
        </View>
      </View>

      {task.always_allowed?.length ? (
        <Section
          title="Allowed without asking"
          footer="Standing approvals this automation may use. Everything else still asks first.">
          {task.always_allowed.map((rule, i) => (
            <ListRow
              key={rule.entry}
              title={rule.tool}
              subtitle={rule.target || undefined}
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

      <View style={styles.block}>
        <AppText variant="label" tone="faint">
          Runs
        </AppText>
        <AppText variant="meta" tone="muted">
          Each run is a live conversation. Open one to see what the coworker did and ask a
          follow-up.
        </AppText>
        {failed ? (
          <Banner
            tone="danger"
            title={`Failed ${failed.count} runs in a row`}
            body={failed.last_error}
          />
        ) : null}
        <View style={[styles.runs, { borderColor: colors.line }]}>
          {runs.length === 0 ? (
            <AppText tone="muted" style={styles.noRuns}>
              No runs yet.
            </AppText>
          ) : (
            runs.map((r, i) => (
              <RunRow
                key={r.run_id}
                run={r}
                isNew={seenAt !== null && r.started_at > seenAt}
                last={i === runs.length - 1}
                onPress={() => {
                  rememberLaunch(r.session_id, { workspace: task.workspace, agent: task.agent });
                  router.push({
                    pathname: '/session/[id]',
                    params: { id: r.session_id, title: task.title },
                  });
                }}
              />
            ))
          )}
        </View>
      </View>

      <Section>
        <ListRow title="Delete automation" destructive onPress={remove} last />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, paddingBottom: space.xxl, gap: space.xl },
  flex: { flex: 1 },
  headerButton: {
    width: hitTarget,
    height: hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: { gap: space.md },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  actions: { flexDirection: 'row', gap: space.sm },
  block: { gap: space.sm },
  instructions: { padding: space.lg, borderRadius: radius.lg },
  runs: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  noRuns: { padding: space.lg },
  run: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  runText: { flex: 1, gap: space.xxs },
  runHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  runWhen: { flexShrink: 1, fontWeight: '500' },
});
