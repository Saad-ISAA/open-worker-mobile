import {
  ApiError,
  NOTIFICATION_SEEN,
  itemFromInbox,
  listPendingInbox,
  questionGateResolution,
  resolutionForFrame,
  resolveInboxItem,
  type InboxItem,
  type InboxItemKind,
} from '@openworker-mobile/protocol';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { TabHeader } from '@/components/tab-header';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Skeleton,
  type BadgeTone,
} from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { TranscriptItem, type CardActions } from '@/features/session/transcript-item';
import { describeError } from '@/features/session/use-session';
import { compactAge } from '@/features/sessions/list-model';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { radius, space } from '@/theme/tokens';

/** The desktop polls the Inbox every 4 s; the server has no push for it. */
const POLL_MS = 4000;

type Filter = 'all' | 'approvals' | 'questions' | 'other';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'approvals', label: 'Approvals' },
  { key: 'questions', label: 'Questions' },
  { key: 'other', label: 'Other' },
];

function matches(filter: Filter, kind: InboxItemKind): boolean {
  if (filter === 'all') return true;
  if (filter === 'approvals') return kind === 'approval';
  if (filter === 'questions') return kind === 'question';
  return kind !== 'approval' && kind !== 'question';
}

const KIND_BADGE: Record<InboxItemKind, { label: string; tone: BadgeTone }> = {
  approval: { label: 'Approval', tone: 'warn' },
  question: { label: 'Question', tone: 'accent' },
  plan: { label: 'Plan', tone: 'teal' },
  directory: { label: 'Folder access', tone: 'warn' },
  tool: { label: 'Tool request', tone: 'warn' },
  connector: { label: 'Connector', tone: 'teal' },
  notification: { label: 'Notice', tone: 'neutral' },
};

function InboxRow({
  row,
  onResolve,
}: {
  row: InboxItem;
  onResolve: (row: InboxItem, resolution: string) => void;
}) {
  const { colors } = useAppTheme();
  const item = useMemo(() => itemFromInbox(row), [row]);

  // Every card answer becomes this row's resolution string.
  const actions: CardActions = {
    approve: (_i, decision) => onResolve(row, decision),
    answer: (_i, text) => onResolve(row, questionGateResolution(text)),
    respond: (_i, frame) => {
      const r = resolutionForFrame(frame);
      if (r) onResolve(row, r);
    },
    retry: () => {},
  };

  return (
    <View style={[styles.row, { borderColor: colors.line, backgroundColor: colors.panel }]}>
      <View style={styles.rowHead}>
        <Badge {...(KIND_BADGE[row.kind] ?? KIND_BADGE.notification)} />
        <View style={styles.flex} />
        <AppText variant="meta" tone="faint">
          {compactAge(row.created_at)}
        </AppText>
      </View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={
          row.session_exists === false
            ? 'Session unavailable'
            : `Open session ${row.session_title || ''}`.trim()
        }
        accessibilityHint="Opens the session this prompt came from"
        disabled={row.session_exists === false}
        onPress={() =>
          router.push({
            pathname: '/session/[id]',
            params: { id: row.session_id, title: row.session_title ?? '' },
          })
        }
        hitSlop={6}
        style={styles.sessionLink}>
        <AppText variant="meta" tone="muted" numberOfLines={1} style={styles.flexShrink}>
          {row.session_exists === false ? 'Session unavailable' : row.session_title || 'Session'}
        </AppText>
        {row.session_exists === false ? null : (
          <Icon name="chevronRight" size={11} color={colors.faint} />
        )}
      </Pressable>
      {item ? (
        <TranscriptItem item={item} index={0} isLast={false} actionable actions={actions} />
      ) : (
        <View style={styles.notice}>
          <AppText>{row.title}</AppText>
          {row.body ? (
            <AppText variant="ui" tone="muted">
              {row.body}
            </AppText>
          ) : null}
          <Button
            title="Dismiss"
            variant="secondary"
            onPress={() => onResolve(row, NOTIFICATION_SEEN)}
          />
        </View>
      )}
    </View>
  );
}

export default function InboxScreen() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(() => (client ? () => listPendingInbox(client) : null), [client]);
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, POLL_MS);
  const [filter, setFilter] = useState<Filter>('all');
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn' | 'danger'; text: string } | null>(
    null,
  );
  // Rows answered here disappear at once instead of waiting for the next poll.
  const [answered, setAnswered] = useState<Set<string>>(new Set());

  const rows = useMemo(
    () => (data ?? []).filter((r) => !answered.has(r.id) && matches(filter, r.kind)),
    [data, answered, filter],
  );
  const total = (data ?? []).filter((r) => !answered.has(r.id)).length;

  const onResolve = useCallback(
    async (row: InboxItem, resolution: string) => {
      if (!client) return;
      setMessage(null);
      setAnswered((s) => new Set(s).add(row.id));
      try {
        const outcome = await resolveInboxItem(client, row, resolution);
        setMessage(
          outcome === 'already_answered'
            ? { tone: 'warn', text: 'Already answered on another device.' }
            : { tone: 'ok', text: 'Answered.' },
        );
      } catch (e) {
        // Put it back: the answer did not reach the server.
        setAnswered((s) => {
          const next = new Set(s);
          next.delete(row.id);
          return next;
        });
        setMessage({
          tone: 'danger',
          text: e instanceof ApiError ? describeError(e) : 'Could not send the answer.',
        });
      }
      await refresh();
    },
    [client, refresh],
  );

  const header = (
    <TabHeader title="Inbox" meta={total > 0 ? `${total} waiting` : undefined}>
      {data ? (
        <View style={styles.filters}>
          {FILTERS.map((f) => (
            <Chip
              key={f.key}
              label={f.label}
              selected={filter === f.key}
              onPress={() => setFilter(f.key)}
            />
          ))}
        </View>
      ) : null}
    </TabHeader>
  );

  if (loading && !data)
    return (
      <View style={[styles.fill, { backgroundColor: colors.chrome }]}>
        {header}
        <View style={styles.page}>
          <Skeleton height={120} />
          <Skeleton height={120} />
        </View>
      </View>
    );

  return (
    <View style={[styles.fill, { backgroundColor: colors.chrome }]}>
      {header}
      {error && !data ? (
        <ErrorState title="Can't reach the server" body={describeError(error)} onRetry={refresh} />
      ) : (
        <FlatList
          style={styles.fill}
          contentContainerStyle={styles.page}
          data={rows}
          keyExtractor={(r) => r.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          ListHeaderComponent={
            error || message ? (
              <View style={styles.header}>
                {error ? (
                  <Banner
                    tone="warn"
                    title="Offline"
                    body="Showing the last list from the server."
                  />
                ) : null}
                {message ? <Banner tone={message.tone} title={message.text} /> : null}
              </View>
            ) : undefined
          }
          renderItem={({ item }) => <InboxRow row={item} onResolve={onResolve} />}
          ListEmptyComponent={
            <EmptyState
              title={filter === 'all' ? 'Nothing pending' : 'Nothing pending here'}
              body="Approvals and questions from sessions you’re not watching land here."
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { padding: space.lg, gap: space.md },
  header: { gap: space.md },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    gap: space.xs,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm },
  sessionLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: space.sm,
    minHeight: 28,
  },
  notice: { gap: space.sm, padding: space.sm },
});
