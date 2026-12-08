import { parseServerTime } from '@openworker-mobile/protocol';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, RefreshControl, StyleSheet } from 'react-native';

import { Badge, EmptyState, ErrorState, ListRow, Skeleton } from '@/components/ui';
import { formatSize, KIND_LABEL, listArtifacts } from '@/features/artifacts/api';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { compactAge } from '@/features/sessions/list-model';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { space } from '@/theme/tokens';

function age(m?: number | string): string {
  if (m === undefined) return '';
  const ms = typeof m === 'number' ? m * 1000 : parseServerTime(m);
  return Number.isNaN(ms) ? '' : compactAge(new Date(ms).toISOString());
}

/** The files a session produced (the server lists up to 80, newest first). */
export default function SessionFilesScreen() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(() => (client ? () => listArtifacts(client, id) : null), [client, id]);
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, 15_000);

  if (loading && !data) return <Skeleton height={200} />;
  if (error && !data)
    return <ErrorState title="Couldn't load files" body={describeError(error)} onRetry={refresh} />;

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      data={data ?? []}
      keyExtractor={(a) => a.path}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      renderItem={({ item, index }) => (
        <ListRow
          title={item.name}
          subtitle={[formatSize(item.size), age(item.modified_at)].filter(Boolean).join(' · ')}
          trailing={<Badge label={KIND_LABEL[item.kind] ?? item.kind} />}
          onPress={() =>
            router.push({
              pathname: '/session/file',
              params: { id, path: item.path, name: item.name },
            })
          }
          last={index === (data?.length ?? 0) - 1}
        />
      )}
      ListEmptyComponent={
        <EmptyState
          title="No files yet"
          body="Files the coworker writes in this session's folder show up here."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg },
});
