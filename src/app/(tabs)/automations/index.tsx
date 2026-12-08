import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { TabHeader } from '@/components/tab-header';
import {
  AppText,
  Badge,
  Banner,
  Button,
  EmptyState,
  ErrorState,
  Skeleton,
  Toggle,
} from '@/components/ui';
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
import { space } from '@/theme/tokens';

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
        { backgroundColor: colors.canvas, borderBottomColor: colors.line },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      <View style={styles.rowText}>
        <AppText numberOfLines={1} style={styles.name}>
          {task.title}
        </AppText>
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
      <Toggle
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

  const header = (
    <TabHeader
      title="Automations"
      action={{
        icon: 'add',
        label: 'New automation',
        onPress: () => router.push('/automation/edit'),
      }}
    />
  );

  if (loading && !data)
    return (
      <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
        {header}
        <View style={styles.skeletons}>
          <Skeleton height={64} />
          <Skeleton height={64} />
        </View>
      </View>
    );

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
      {header}
      {/* Unlike the desktop, a failed list is not shown as "no automations". */}
      {error && !data ? (
        <ErrorState title="Can't reach the server" body={describeError(error)} onRetry={refresh} />
      ) : (
        <FlatList
          style={styles.fill}
          data={data ?? []}
          keyExtractor={(t) => t.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          ListHeaderComponent={
            error || actionError ? (
              <View style={styles.banners}>
                {error ? (
                  <Banner
                    tone="warn"
                    title="Offline"
                    body="Showing the last list from the server."
                  />
                ) : null}
                {actionError ? (
                  <Banner tone="danger" title="That didn't work" body={actionError} />
                ) : null}
              </View>
            ) : undefined
          }
          renderItem={({ item }) => (
            <AutomationRow task={item} onToggle={(on) => toggle(item, on)} />
          )}
          ListFooterComponent={
            data && data.length > 0 ? (
              <AppText variant="meta" tone="faint" style={styles.footer}>
                These run on the server on a schedule, even when no app is open.
              </AppText>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <EmptyState
                title="No automations yet"
                body="Automations run a coworker on a schedule, like a morning brief or a weekly report. They run on the server, even when no app is open."
              />
              <Button title="New automation" onPress={() => router.push('/automation/edit')} />
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  skeletons: { padding: space.lg, gap: space.md },
  banners: { padding: space.lg, gap: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl - 4,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { fontWeight: '500' },
  rowText: { flex: 1, gap: space.xxs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xxs },
  footer: { padding: space.xl - 4, textAlign: 'center' },
  empty: { padding: space.lg, gap: space.lg },
});
