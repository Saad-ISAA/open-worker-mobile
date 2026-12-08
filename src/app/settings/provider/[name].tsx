import { transportRisk } from '@openworker-mobile/protocol';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { SecretField } from '@/components/secret-field';
import { AppText, Badge, Banner, Button, ErrorState, Skeleton } from '@/components/ui';
import {
  getProviders,
  removeProvider,
  saveProvider,
  verifyProvider,
  type ProviderInfo,
} from '@/features/models/api';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

type Result = { tone: 'ok' | 'warn' | 'danger'; title: string; body?: string } | null;

function formatDate(iso?: string | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t).toLocaleDateString();
}

/**
 * Set up one provider on the server: its key and fields, a live test, save and remove.
 * The key crosses to the server once, in the request body, and is kept only in this
 * screen's state; it is cleared after saving and the server never sends it back.
 */
export default function ProviderScreen() {
  const { colors, type } = useAppTheme();
  const { name } = useLocalSearchParams<{ name: string }>();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const server = active.status === 'ready' ? active.server : null;

  const [provider, setProvider] = useState<ProviderInfo | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'test' | 'save' | 'remove' | null>(null);
  const [result, setResult] = useState<Result>(null);

  useEffect(() => {
    if (!client) return;
    let alive = true;
    getProviders(client)
      .then((all) => {
        if (!alive) return;
        const p = all.find((x) => x.name === name) ?? null;
        setProvider(p);
        // Prefill non-secret fields: the saved value, else the provider's default.
        const init: Record<string, string> = {};
        for (const f of p?.fields ?? [])
          if (!f.secret) init[f.key] = p?.values?.[f.key] ?? f.default ?? '';
        setValues(init);
      })
      .catch((e) => alive && setLoadError(e));
    return () => {
      alive = false;
    };
  }, [client, name]);

  const risk = useMemo(() => (server ? transportRisk(server.url) : 'secure'), [server]);
  const hasSecret = (provider?.fields ?? []).some((f) => f.secret);

  /** Fields to send: only filled values, so an empty key field keeps the saved key. */
  const payload = () =>
    Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ''));

  /** The key goes over the same connection as the token; ask on http, refuse on public http. */
  const withTransportCheck = (then: () => void) => {
    const sendsSecret = (provider?.fields ?? []).some((f) => f.secret && values[f.key]?.trim());
    if (!sendsSecret || risk === 'secure') return then();
    if (risk === 'cleartext_public') {
      setResult({
        tone: 'danger',
        title: 'Not sent',
        body: 'This server is reached over plain http on a public network. Use https (or a VPN such as Tailscale) to send an API key.',
      });
      return;
    }
    Alert.alert(
      'Send the key over http?',
      'The connection to this server is not encrypted, but it is a private or Tailscale address.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Send', onPress: then },
      ],
    );
  };

  const test = () =>
    withTransportCheck(async () => {
      if (!client) return;
      setBusy('test');
      setResult(null);
      try {
        const r = await verifyProvider(client, name, payload());
        setResult(
          r.ok
            ? r.warning
              ? { tone: 'warn', title: 'Works, with a caveat', body: r.warning }
              : { tone: 'ok', title: 'Works' }
            : { tone: 'danger', title: "Didn't work", body: r.error },
        );
      } catch (e) {
        setResult({ tone: 'danger', title: "Couldn't test", body: describeError(e) });
      } finally {
        setBusy(null);
      }
    });

  const save = () =>
    withTransportCheck(async () => {
      if (!client) return;
      setBusy('save');
      setResult(null);
      try {
        const r = await saveProvider(client, name, payload());
        // Never keep the key around once the server has it.
        setValues((v) => {
          const next = { ...v };
          for (const f of provider?.fields ?? []) if (f.secret) next[f.key] = '';
          return next;
        });
        setResult({
          tone: 'ok',
          title: 'Saved',
          body: r.recommended_model
            ? `Added ${r.recommended_model}. Choose the models you want next.`
            : undefined,
        });
        const all = await getProviders(client);
        setProvider(all.find((x) => x.name === name) ?? null);
      } catch (e) {
        setResult({ tone: 'danger', title: "Couldn't save", body: describeError(e) });
      } finally {
        setBusy(null);
      }
    });

  const remove = () =>
    Alert.alert(`Remove ${provider?.title ?? name}?`, 'The key is deleted from the server.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          if (!client) return;
          setBusy('remove');
          try {
            await removeProvider(client, name);
            router.back();
          } catch (e) {
            setResult({ tone: 'danger', title: "Couldn't remove", body: describeError(e) });
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  if (loadError)
    return <ErrorState title="Couldn't load the provider" body={describeError(loadError)} />;
  if (!provider)
    return (
      <View style={styles.page}>
        <Skeleton height={120} />
      </View>
    );

  const saved = formatDate(provider.key_set_at);
  const used = formatDate(provider.last_used_at);
  const missingRequired = (provider.fields ?? []).some(
    (f) => f.required !== false && f.secret && !values[f.key]?.trim() && !provider.configured,
  );

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: provider.title }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.page}>
        {provider.blurb ? <AppText tone="muted">{provider.blurb}</AppText> : null}
        {provider.configured ? (
          <View style={styles.row}>
            <Badge
              label={provider.key_source === 'env' ? 'Key from server environment' : 'Key saved'}
              tone="ok"
            />
            {saved ? (
              <AppText variant="meta" tone="faint">
                Saved {saved}
                {used ? ` · last used ${used}` : ''}
              </AppText>
            ) : null}
          </View>
        ) : null}

        {(provider.fields ?? []).map((f) =>
          f.secret ? (
            <SecretField
              key={f.key}
              label={
                provider.configured ? `${f.label} (leave empty to keep the saved key)` : f.label
              }
              value={values[f.key] ?? ''}
              onChangeText={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
              placeholder={f.placeholder}
            />
          ) : (
            <View key={f.key} style={styles.field}>
              <AppText variant="meta" tone="muted">
                {f.label}
              </AppText>
              <TextInput
                value={values[f.key] ?? ''}
                onChangeText={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
                placeholder={f.placeholder}
                placeholderTextColor={colors.placeholder}
                accessibilityLabel={f.label}
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
                keyboardType={f.key.includes('url') ? 'url' : 'default'}
                style={[
                  styles.input,
                  type.body,
                  { backgroundColor: colors.paper, color: colors.ink },
                ]}
              />
              {f.help ? (
                <AppText variant="meta" tone="faint">
                  {f.help}
                </AppText>
              ) : null}
            </View>
          ),
        )}

        {result ? <Banner tone={result.tone} title={result.title} body={result.body} /> : null}

        <View style={styles.row}>
          <Button
            title="Test"
            variant="secondary"
            onPress={test}
            loading={busy === 'test'}
            disabled={!!busy}
          />
          <Button
            title="Save"
            onPress={save}
            loading={busy === 'save'}
            disabled={!!busy || missingRequired}
          />
        </View>
        {provider.configured ? (
          <Button
            title="Choose models"
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/settings/pick-model', params: { provider: name } })
            }
          />
        ) : null}
        {provider.configured && (provider.key_source === 'store' || !hasSecret) ? (
          <Button
            title="Remove"
            variant="danger"
            onPress={remove}
            loading={busy === 'remove'}
            disabled={!!busy}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  field: { gap: space.xs },
  input: { minHeight: hitTarget, borderRadius: radius.md, paddingHorizontal: space.lg },
});
