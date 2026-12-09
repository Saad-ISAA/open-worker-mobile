import { ApiError, type SessionInfo } from '@openworker-mobile/protocol';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { TextPrompt } from '@/components/text-prompt';
import { AppText, Banner, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { getModelSettings } from '@/features/models/api';
import { ServerSwitcherButton } from '@/features/servers/server-switcher';
import {
  deleteSession,
  listSessions,
  renameSession,
  setArchived,
  setPinned,
} from '@/features/sessions/api';
import { compactAge, sectionSessions } from '@/features/sessions/list-model';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

const LOGO = require('@/assets/images/logo-mark.png');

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
  const attention = session.attention ?? 0;
  const waiting = attention > 0;
  const dot = waiting
    ? colors.accent
    : working
      ? colors.okDot
      : sleeping
        ? colors.faint
        : colors.lineStrong;
  const origin = session.origin_label ? `from ${session.origin_label}` : null;
  const detail = waiting
    ? `Waiting for you${attention > 1 ? ` · ${attention} items` : ''}`
    : [working ? 'Working' : sleeping ? 'Sleeping' : null, session.agent, origin]
        .filter(Boolean)
        .join(' · ');
  const title = session.title || 'New session';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      accessibilityHint="Opens the session. Long press for more actions."
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.chromePressed }]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          <AppText numberOfLines={1} style={styles.rowTitle}>
            {title}
          </AppText>
          <AppText variant="meta" tone="faint">
            {compactAge(session.updated_at)}
          </AppText>
        </View>
        <AppText variant="meta" tone={waiting ? 'warn' : 'muted'} numberOfLines={1}>
          {detail}
        </AppText>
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
  // A server with no working model fails every new session; say so up front.
  const settingsFetcher = useMemo(() => (client ? () => getModelSettings(client) : null), [client]);
  const { data: modelSettings } = usePolled(settingsFetcher, 30_000);
  const noModel = modelSettings ? modelSettings.any_model_ready === false : false;
  const insets = useSafeAreaInsets();
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState('');
  const [renaming, setRenaming] = useState<SessionInfo | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const sessions = useMemo(() => data ?? [], [data]);
  const sections = useMemo(
    () => sectionSessions(sessions, { showArchived, query }),
    [sessions, showArchived, query],
  );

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
    router.push({ pathname: '/session/[id]', params: { id: s.session_id, title: s.title ?? '' } });
  const newSession = () => router.push('/session/new');

  return (
    <View style={[styles.screen, { backgroundColor: colors.chrome }]}>
      <View style={[styles.top, { paddingTop: insets.top + space.xs }]}>
        <View style={styles.brand}>
          <Image source={LOGO} style={styles.logo} accessibilityIgnoresInvertColors />
          <AppText variant="heading" style={styles.wordmark} accessibilityRole="header">
            Open Worker Mobile
          </AppText>
          <View style={styles.flex} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New session"
            onPress={newSession}
            style={({ pressed }) => [
              styles.iconButton,
              pressed && { backgroundColor: colors.chromePressed },
            ]}>
            <Icon name="compose" size={22} color={colors.ink} />
          </Pressable>
        </View>
        {active.status === 'ready' ? <ServerSwitcherButton server={active.server} /> : null}
        <View style={[styles.search, { backgroundColor: colors.solid }]}>
          <Icon name="search" size={15} color={colors.faint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search sessions"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Search sessions"
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
            style={[styles.searchInput, { color: colors.ink }]}
          />
        </View>
      </View>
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
          keyboardDismissMode="on-drag"
          style={[styles.list, { backgroundColor: colors.canvas, borderTopColor: colors.line }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          ListHeaderComponent={
            <View style={error || actionError || noModel ? styles.header : null}>
              {noModel ? (
                <Banner
                  tone="warn"
                  title="No model is ready on this server"
                  body="Coworkers need a model to answer. Add a provider and its API key first."
                  action={{
                    label: 'Set up',
                    onPress: () => router.push('/settings/models'),
                  }}
                />
              ) : null}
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
            query.trim() ? (
              <EmptyState title="No matches" body={`No session matches “${query.trim()}”.`} />
            ) : (
              <EmptyState
                title="No sessions yet"
                body="Start a session to work with a coworker on this server."
                action={{ label: 'New session', onPress: newSession }}
              />
            )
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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  top: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 },
  logo: { width: 30, height: 30 },
  wordmark: { fontWeight: '700', letterSpacing: -0.3 },
  iconButton: {
    width: hitTarget,
    height: hitTarget,
    borderRadius: radius.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -space.sm,
  },
  search: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  list: { borderTopWidth: StyleSheet.hairlineWidth },
  header: { padding: space.lg, gap: space.md },
  sectionHeader: { paddingHorizontal: space.xl - 4, paddingTop: space.lg, paddingBottom: space.xs },
  row: {
    minHeight: hitTarget + 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    paddingHorizontal: space.xl - 4,
    paddingVertical: space.md - 2,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  rowText: { flex: 1, gap: space.xxs },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  rowTitle: { flex: 1, fontWeight: '500' },
  skeletons: { padding: space.lg, gap: space.xl },
  skeletonRow: { gap: space.sm },
});
