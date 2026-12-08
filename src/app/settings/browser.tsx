import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Badge, Banner, Button, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import {
  closeBrowser,
  getBrowserState,
  screenshotUri,
  setupHint,
  takeScreenshot,
  type BrowserError,
} from '@/features/browser/api';
import { visibleText } from '@/features/session/humanize';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { radius, space } from '@/theme/tokens';

/**
 * The agent's browser on the server: which page it has open, what it last did, and a
 * screenshot. No desktop screen shows this; it lets you check on a browsing coworker from
 * the phone. Polls only while the screen is visible.
 */
export default function BrowserScreen() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(() => (client ? () => getBrowserState(client) : null), [client]);
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, 3000);
  const [busy, setBusy] = useState<'shot' | 'close' | null>(null);
  const [actionError, setActionError] = useState<Partial<BrowserError> | null>(null);

  const shot = async () => {
    if (!client) return;
    setBusy('shot');
    setActionError(null);
    try {
      const r = await takeScreenshot(client);
      if (r.error) setActionError(r);
      await refresh();
    } catch (e) {
      setActionError({ error: describeError(e) });
    } finally {
      setBusy(null);
    }
  };

  const close = () =>
    Alert.alert('Close the browser?', 'The coworker’s open pages are closed on the server.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Close browser',
        style: 'destructive',
        onPress: async () => {
          if (!client) return;
          setBusy('close');
          setActionError(null);
          try {
            const r = await closeBrowser(client);
            if (r.error) setActionError(r);
            await refresh();
          } catch (e) {
            setActionError({ error: describeError(e) });
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  if (loading && !data)
    return (
      <View style={styles.page}>
        <Skeleton height={60} />
        <Skeleton height={220} />
      </View>
    );
  if (error && !data)
    return (
      <ErrorState title="Can't reach the server" body={describeError(error)} onRetry={refresh} />
    );

  const image = screenshotUri(data);
  const hint = setupHint(actionError ?? undefined);
  const last = [data?.last_action, data?.last_result].filter(Boolean).join(' · ');

  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {actionError?.error ? (
        <Banner
          tone={hint ? 'warn' : 'danger'}
          title={hint ? 'The server can’t start its browser' : 'That didn’t work'}
          body={hint ?? visibleText(actionError.error)}
        />
      ) : null}

      {!data?.open ? (
        <EmptyState
          title="No browser open"
          body="When a coworker browses the web with its browser tools, its page shows up here."
        />
      ) : (
        <>
          <View style={styles.head}>
            <View style={styles.titleRow}>
              <AppText variant="heading" numberOfLines={2} style={styles.flex}>
                {visibleText(data.title || 'Untitled page')}
              </AppText>
              <Badge label={visibleText(data.status || 'open')} tone="ok" />
            </View>
            <AppText variant="mono" tone="muted" numberOfLines={2} selectable>
              {visibleText(data.url)}
            </AppText>
            {last ? (
              <AppText variant="meta" tone="faint" numberOfLines={2}>
                Last: {visibleText(last)}
              </AppText>
            ) : null}
            {data.last_error ? (
              <AppText variant="meta" tone="danger" numberOfLines={3}>
                {visibleText(data.last_error)}
              </AppText>
            ) : null}
          </View>

          {image ? (
            <View style={[styles.frame, { borderColor: colors.line }]}>
              <Image
                source={{ uri: image }}
                style={styles.image}
                contentFit="contain"
                accessibilityLabel={`Screenshot of ${visibleText(data.title || 'the page')}`}
              />
            </View>
          ) : (
            <AppText tone="muted">No screenshot yet. Take one to see the page.</AppText>
          )}

          <View style={styles.actions}>
            <Button
              title="Take a screenshot"
              onPress={shot}
              loading={busy === 'shot'}
              disabled={busy !== null}
              style={styles.flex}
            />
            <Button
              title="Close browser"
              variant="secondary"
              onPress={close}
              loading={busy === 'close'}
              disabled={busy !== null}
              style={styles.flex}
            />
          </View>
          <AppText variant="meta" tone="faint">
            Screenshots are about 100 KB each. The page refreshes every few seconds while this
            screen is open.
          </AppText>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg },
  flex: { flex: 1 },
  head: { gap: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  frame: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  image: { width: '100%', aspectRatio: 1280 / 900 },
  actions: { flexDirection: 'row', gap: space.sm },
});
