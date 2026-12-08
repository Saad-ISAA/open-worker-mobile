import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Badge, Banner, Button, ErrorState, ListRow, Section, Skeleton } from '@/components/ui';
import {
  getModelSettings,
  getProviders,
  modelLabel,
  removeModel,
  setDefaultModel,
  type ModelSettings,
  type ProviderInfo,
} from '@/features/models/api';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

function providerStatus(
  p: ProviderInfo,
): { label: string; tone: 'ok' | 'neutral' | 'teal' } | null {
  if (p.kind === 'local') return p.alive ? { label: 'Running', tone: 'ok' } : null;
  if (!p.configured) return null;
  if (p.key_source === 'env') return { label: 'From server environment', tone: 'teal' };
  return { label: 'Key saved', tone: 'ok' };
}

export default function ModelsScreen() {
  const { colors, type } = useAppTheme();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(
    () =>
      client
        ? async () => {
            const [providers, settings] = await Promise.all([
              getProviders(client),
              getModelSettings(client),
            ]);
            return { providers, settings };
          }
        : null,
    [client],
  );
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, 15_000);
  const [query, setQuery] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const settings: ModelSettings | undefined = data?.settings;
  const providers = useMemo(() => data?.providers ?? [], [data]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? providers.filter((p) => `${p.title} ${p.name}`.toLowerCase().includes(q))
      : providers;
  }, [providers, query]);
  // Cloud providers with a saved or environment key first; local servers only when running.
  const connected = filtered.filter((p) => (p.kind === 'local' ? p.alive : p.configured));
  const available = filtered.filter(
    (p) => !(p.kind === 'local' ? p.alive : p.configured) && p.auth !== 'oauth',
  );

  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      if (!client) return;
      setActionError(null);
      try {
        await fn();
      } catch (e) {
        setActionError(describeError(e));
      }
      await refresh();
    },
    [client, refresh],
  );

  const modelActions = (model: string) => {
    if (!client) return;
    Alert.alert(modelLabel(settings, model), undefined, [
      ...(settings?.model !== model
        ? [{ text: 'Make default', onPress: () => act(() => setDefaultModel(client, model)) }]
        : []),
      {
        text: 'Remove from picker',
        style: 'destructive' as const,
        onPress: () => act(() => removeModel(client, model)),
      },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  if (loading && !data)
    return (
      <View style={styles.page}>
        <Skeleton height={64} />
        <Skeleton height={200} />
      </View>
    );
  if (error && !data)
    return (
      <ErrorState title="Couldn't load models" body={describeError(error)} onRetry={refresh} />
    );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {settings && !settings.any_model_ready ? (
        <Banner
          tone="warn"
          title="No model is ready"
          body="Connect a provider below. Sessions can't answer until a model works."
        />
      ) : null}
      {actionError ? <Banner tone="danger" title="That didn't work" body={actionError} /> : null}

      {settings ? (
        <Section
          title="Default model"
          footer="New sessions start with this model. Tap a model to change it.">
          {settings.models.map((m, i) => (
            <ListRow
              key={m}
              title={modelLabel(settings, m)}
              subtitle={m}
              onPress={() => modelActions(m)}
              last={i === settings.models.length - 1}
              trailing={
                m === settings.model ? (
                  <Badge
                    label={settings.model_ready ? 'Default · ready' : 'Default · not ready'}
                    tone={settings.model_ready ? 'ok' : 'warn'}
                  />
                ) : undefined
              }
            />
          ))}
        </Section>
      ) : null}

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search providers"
        placeholderTextColor={colors.placeholder}
        accessibilityLabel="Search providers"
        autoCorrect={false}
        autoCapitalize="none"
        style={[styles.search, type.body, { backgroundColor: colors.paper, color: colors.ink }]}
      />

      {connected.length ? (
        <Section title="Connected">
          {connected.map((p, i) => {
            const st = providerStatus(p);
            return (
              <ListRow
                key={p.name}
                title={p.title}
                subtitle={p.recommended_model ? `Recommended: ${p.recommended_model}` : undefined}
                onPress={() =>
                  router.push({ pathname: '/settings/provider/[name]', params: { name: p.name } })
                }
                trailing={st ? <Badge label={st.label} tone={st.tone} /> : undefined}
                last={i === connected.length - 1}
              />
            );
          })}
        </Section>
      ) : null}

      <Section
        title="Available"
        footer="Sign-in providers (ChatGPT plan, OpenRouter account) need the desktop app.">
        {available.map((p, i) => (
          <ListRow
            key={p.name}
            title={p.title}
            subtitle={p.kind === 'local' ? 'Runs on the server machine' : p.blurb}
            onPress={() =>
              router.push({ pathname: '/settings/provider/[name]', params: { name: p.name } })
            }
            last={i === available.length - 1}
          />
        ))}
      </Section>

      <Button title="Refresh" variant="plain" onPress={refresh} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg },
  search: { minHeight: hitTarget, borderRadius: radius.md, paddingHorizontal: space.lg },
});
