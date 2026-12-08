import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Switch, View } from 'react-native';

import { AppText, Badge, Banner, Button, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import {
  formatWhen,
  listAutomations,
  setEnabled,
  type Automation,
} from '@/features/automations/api';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { radius, space } from '@/theme/tokens';

const STATUS_TONE = { ok: 'ok', error: 'danger', skipped: 'neutral', running: 'accent' } as const;

function AutomationRow({ task, onToggle }: { task: Automation; onToggle: (on: boolean) => void }) {
  const { colors } = useAppTheme();
  const status = task.last_status as keyof typeof STATUS_TONE | undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${task.title}, ${task.enabled ? task.schedule : 'paused'}`}
      onPress={() => router.push({ pathname: '/automation/[id]', params: { id: task.id } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.panel, borderColor: colors.line },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      <View style={styles.rowText}>
        <AppText numberOfLines={1}>{task.title}</AppText>
        <AppText variant="meta" tone="muted" numberOfLines={1}>
          {task.enabled ? task.schedule : 'Paused'}
          {task.enabled && task.next_run ? ` · next ${formatWhen(task.next_run)}` : ''}
        </AppText>
        <View style={styles.badges}>
          {status && STATUS_TONE[status] ? (
            <Badge label={`Last: ${status}`} tone={STATUS_TONE[status]} />
          ) : null}
          {task.run_count ? (
            <Badge label={`${task.run_count} ${task.run_count === 1 ? 'run' : 'runs'}`} />
          ) : null}
          {task.unseen_runs ? (
            <Badge
              label={`${task.unseen_runs} new`}
              tone={task.unseen_failed ? 'danger' : 'accent'}
            />
          ) : null}
        </View>
      </View>
      <Switch
        value={task.enabled}
        onValueChange={onToggle}
        accessibilityLabel={task.enabled ? `Pause ${task.title}` : `Resume ${task.title}`}
      />
    </Pressable>
  );
}

export default function AutomationsScreen() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(() => (client ? () => listAutomations(client) : null), [client]);
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, 5000);
  const [actionError, setActionError] = useState<string | null>(null);

  const toggle = useCallback(
    async (task: Automation, on: boolean) => {
      if (!client) return;
      setActionError(null);
      try {
        await setEnabled(client, task.id, on);
      } catch (e) {
        setActionError(describeError(e));
      }
      await refresh();
    },
    [client, refresh],
  );

  if (loading && !data)
    return (
      <View style={[styles.page, styles.skeletons]}>
        <Skeleton height={80} />
        <Skeleton height={80} />
      </View>
    );
  // Unlike the desktop, a failed list is not shown as "no automations".
  if (error && !data)
    return (
      <ErrorState title="Can't reach the server" body={describeError(error)} onRetry={refresh} />
    );

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      data={data ?? []}
      keyExtractor={(t) => t.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Button title="New automation" onPress={() => router.push('/automation/edit')} />
          <AppText variant="meta" tone="muted">
            Recurring tasks this server runs on a schedule, even when no app is open.
          </AppText>
          {error ? (
            <Banner tone="warn" title="Offline" body="Showing the last list from the server." />
          ) : null}
          {actionError ? (
            <Banner tone="danger" title="That didn't work" body={actionError} />
          ) : null}
        </View>
      }
      renderItem={({ item }) => <AutomationRow task={item} onToggle={(on) => toggle(item, on)} />}
      ListEmptyComponent={
        <EmptyState
          title="No automations yet"
          body="Automations run a coworker on a schedule, like a morning brief or a weekly report."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  skeletons: { paddingTop: 140 },
  header: { gap: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: space.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
