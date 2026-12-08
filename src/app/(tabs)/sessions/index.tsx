import { ApiError, type SessionInfo } from '@openworker-mobile/protocol';
import { router, Stack } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { TextPrompt } from '@/components/text-prompt';
import { AppText, Banner, Button, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import {
  deleteSession,
  listSessions,
  renameSession,
  setArchived,
  setPinned,
} from '@/features/sessions/api';
import { compactAge, sectionSessions, waitingCount } from '@/features/sessions/list-model';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, space } from '@/theme/tokens';

const POLL_MS = 5000;

function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.serverMessage ?? e.message;
  return 'Something went wrong.';
}

function SessionRow({
  session,
  onPress,
  onLongPress,
}: {
  session: SessionInfo;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { colors } = useAppTheme();
  const working = session.liveness === 'working';
  const sleeping = session.liveness === 'sleeping';
  const waiting = (session.attention ?? 0) > 0;
  const status = [working && 'working now', sleeping && 'sleeping', waiting && 'waiting for you']
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${session.title || 'New session'}${status ? `, ${status}` : ''}`}
      accessibilityHint="Opens the session. Long press for more actions."
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.line },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      <View style={styles.rowText}>
        <AppText numberOfLines={1}>
          {session.pinned ? '📌 ' : ''}
          {session.title || 'New session'}
        </AppText>
        <AppText variant="meta" tone="muted" numberOfLines={1}>
          {[session.agent, session.origin_label && `from ${session.origin_label}`]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
      </View>
      <AppText variant="meta" tone="faint">
        {compactAge(session.updated_at)}
      </AppText>
      <View style={styles.indicators}>
        {working ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
        {sleeping ? <View style={[styles.dot, { backgroundColor: colors.faint }]} /> : null}
        {waiting ? <View style={[styles.dot, { backgroundColor: colors.warnInk }]} /> : null}
      </View>
    </Pressable>
  );
}

export default function SessionsScreen() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(() => (client ? () => listSessions(client) : null), [client]);
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, POLL_MS);
  const [showArchived, setShowArchived] = useState(false);
  const [renaming, setRenaming] = useState<SessionInfo | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const sessions = useMemo(() => data ?? [], [data]);
  const sections = useMemo(
    () => sectionSessions(sessions, { showArchived }),
    [sessions, showArchived],
  );
  const waiting = waitingCount(sessions);

  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      setActionError(null);
      try {
        await fn();
      } catch (e) {
        setActionError(errorText(e));
      }
      await refresh();
    },
    [refresh],
  );

  const openActions = (s: SessionInfo) => {
    if (!client) return;
    Alert.alert(s.title || 'New session', undefined, [
      { text: 'Rename', onPress: () => setRenaming(s) },
      {
        text: s.pinned ? 'Unpin' : 'Pin',
        onPress: () => act(() => setPinned(client, s.session_id, !s.pinned)),
      },
      {
        text: s.archived ? 'Unarchive' : 'Archive',
        onPress: () => act(() => setArchived(client, s.session_id, !s.archived)),
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          Alert.alert(
            'Delete this session?',
            'The conversation, its recordings and its pending approvals are removed from the server. This cannot be undone.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => act(() => deleteSession(client, s.session_id)),
              },
            ],
          ),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const open = (s: SessionInfo) =>
    router.push({ pathname: '/sessions/[id]', params: { id: s.session_id, title: s.title ?? '' } });
  const newSession = () => router.push('/sessions/new');
  const serverName = active.status === 'ready' ? active.server.name : 'Sessions';

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Sessions',
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Server: ${serverName}. Switch server`}
              onPress={() => router.push('/connect')}
              hitSlop={8}>
              <AppText tone="accent" variant="ui" numberOfLines={1}>
                {serverName}
              </AppText>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New session"
              onPress={newSession}
              hitSlop={8}>
              <AppText tone="accent" variant="heading">
                ＋
              </AppText>
            </Pressable>
          ),
        }}
      />
      {loading && !data ? (
        <View style={styles.skeletons}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.skeletonRow}>
              <Skeleton width="70%" height={16} />
              <Skeleton width="40%" height={12} />
            </View>
          ))}
        </View>
      ) : error && !data ? (
        <ErrorState title="Can't reach the server" body={errorText(error)} onRetry={refresh} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(s) => s.session_id}
          contentInsetAdjustmentBehavior="automatic"
          style={{ backgroundColor: colors.canvas }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          ListHeaderComponent={
            <View style={styles.header}>
              {error ? (
                <Banner
                  tone="warn"
                  title="Reconnecting…"
                  body="Showing the last list from the server."
                />
              ) : null}
              {actionError ? (
                <Banner tone="danger" title="That didn't work" body={actionError} />
              ) : null}
              {waiting > 0 ? (
                <Button
                  title={`${waiting} waiting for you`}
                  variant="secondary"
                  onPress={() => router.push('/inbox')}
                />
              ) : null}
            </View>
          }
          renderSectionHeader={({ section }) =>
            section.key === 'archived' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showArchived }}
                onPress={() => setShowArchived((v) => !v)}
                style={[styles.sectionHeader, { backgroundColor: colors.canvas }]}>
                <AppText variant="label" tone="muted">
                  {section.title} {showArchived ? '▾' : '▸'}
                </AppText>
              </Pressable>
            ) : (
              <View style={[styles.sectionHeader, { backgroundColor: colors.canvas }]}>
                <AppText variant="label" tone="muted">
                  {section.title}
                </AppText>
              </View>
            )
          }
          renderItem={({ item }) => (
            <SessionRow
              session={item}
              onPress={() => open(item)}
              onLongPress={() => openActions(item)}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              title="No sessions yet"
              body="Start a session to work with a coworker on this server."
              action={{ label: 'New session', onPress: newSession }}
            />
          }
        />
      )}
      {renaming && client ? (
        <TextPrompt
          visible
          title="Rename session"
          initialValue={renaming.title ?? ''}
          maxLength={120}
          onCancel={() => setRenaming(null)}
          onSubmit={(title) => {
            const id = renaming.session_id;
            setRenaming(null);
            void act(() => renameSession(client, id, title));
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { padding: space.lg, gap: space.md },
  sectionHeader: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  row: {
    minHeight: hitTarget + 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: space.xxs },
  indicators: { flexDirection: 'row', gap: space.xs, minWidth: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  skeletons: { padding: space.lg, gap: space.xl, paddingTop: 140 },
  skeletonRow: { gap: space.sm },
});
