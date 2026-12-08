import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';

import { AppText, Badge, Banner, ErrorState, ListRow, Section, Skeleton } from '@/components/ui';
import {
  addModel,
  getCatalog,
  getModelSettings,
  setDefaultModel,
  type CatalogRow,
} from '@/features/models/api';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { usePolled } from '@/hooks/use-polled';
import { space } from '@/theme/tokens';

/** The provider's own model list for the saved key: add a model to the picker, make it the default. */
export default function PickModelScreen() {
  const { provider } = useLocalSearchParams<{ provider: string }>();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(
    () =>
      client
        ? async () => {
            const [catalog, settings] = await Promise.all([
              getCatalog(client, provider, true),
              getModelSettings(client),
            ]);
            return { catalog, settings };
          }
        : null,
    [client, provider],
  );
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, 60_000);
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);

  const rows = useMemo(() => {
    const all = (data?.catalog.rows ?? []).filter((r) => r.kind !== 'image' && r.kind !== 'audio');
    // Models usable with this key first.
    return [...all.filter((r) => r.on_key), ...all.filter((r) => !r.on_key)];
  }, [data]);
  const picked = new Set(data?.settings.models ?? []);

  const choose = useCallback(
    async (row: CatalogRow) => {
      if (!client) return;
      setMessage(null);
      try {
        if (!picked.has(row.model)) await addModel(client, row.model);
        await setDefaultModel(client, row.model);
        setMessage({ tone: 'ok', text: `${row.label ?? row.model} is now the default model.` });
      } catch (e) {
        setMessage({ tone: 'danger', text: describeError(e) });
      }
      await refresh();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, refresh, data],
  );

  if (loading && !data) return <Skeleton height={300} />;
  if (error && !data)
    return (
      <ErrorState title="Couldn't load models" body={describeError(error)} onRetry={refresh} />
    );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {message ? <Banner tone={message.tone} title={message.text} /> : null}
      {data?.catalog.listing === 'error' ? (
        <Banner
          tone="warn"
          title="Couldn't fetch the live list"
          body={data.catalog.error ?? undefined}
        />
      ) : null}
      <AppText tone="muted">
        Tap a model to add it and make it the default for new sessions.
      </AppText>
      <Section title="Models">
        {rows.map((r, i) => (
          <ListRow
            key={r.model}
            title={r.label ?? r.id}
            subtitle={[r.model, r.on_key ? null : 'not available on this key']
              .filter(Boolean)
              .join(' · ')}
            onPress={r.on_key ? () => choose(r) : undefined}
            last={i === rows.length - 1}
            trailing={
              data?.settings.model === r.model ? (
                <Badge label="Default" tone="ok" />
              ) : picked.has(r.model) ? (
                <Badge label="In picker" />
              ) : r.recommended ? (
                <Badge label="Recommended" tone="accent" />
              ) : undefined
            }
          />
        ))}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg },
});
