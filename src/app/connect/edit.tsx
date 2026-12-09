import {
  isTailnet,
  normalizeServerUrl,
  transportRisk,
  validateServer,
  type ValidationFailure,
  type ValidationResult,
  type ValidationStep,
  type ValidationStepId,
} from '@openworker-mobile/protocol';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AvoidKeyboard } from '@/components/avoid-keyboard';
import { SecretField } from '@/components/secret-field';
import { AppText, Banner, Button } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { nativeSocketFactory } from '@/features/servers/native-socket';
import { serverStore } from '@/features/servers/storage';
import { useServers } from '@/features/servers/use-servers';
import { useAppTheme } from '@/theme/theme-provider';
import { fonts, hitTarget, radius, space } from '@/theme/tokens';

const STEP_LABEL: Record<ValidationStepId, string> = {
  reach: 'Server reachable',
  token: 'Token accepted',
  kind: 'Standalone OpenWorker server',
  settings: 'Settings readable',
  live: 'Live updates',
};

const FAILURE: Record<ValidationFailure, { title: string; body: string }> = {
  unreachable: {
    title: "Can't reach the server",
    body: 'Check the address and port, that the server is running, and that this phone is on the same network or VPN (for example Tailscale).',
  },
  not_openworker: {
    title: "This doesn't look like an OpenWorker server",
    body: 'Something answered at this address, but not OpenWorker. Check the port, and that the address has no path after it.',
  },
  bad_token: {
    title: 'The server rejected this token',
    body: 'Copy the token again from the server (COWORKER_API_TOKEN). A server started without a fixed token makes a new one each time it restarts.',
  },
  cloud: {
    title: 'OpenWorker Cloud is not supported',
    body: 'This app connects to a server you run yourself.',
  },
  insecure_transport: {
    title: 'Not sent',
    body: 'The token was not sent over the unencrypted connection.',
  },
  error: { title: 'Something went wrong', body: 'The server answered with an error. Try again.' },
};

function StepRow({ step }: { step: ValidationStep }) {
  const mark = {
    pending: { glyph: '○', tone: 'faint' as const },
    running: { glyph: '…', tone: 'muted' as const },
    ok: { glyph: '✓', tone: 'ok' as const },
    warn: { glyph: '!', tone: 'warn' as const },
    fail: { glyph: '✕', tone: 'danger' as const },
    skipped: { glyph: '–', tone: 'faint' as const },
  }[step.status];
  return (
    <View style={styles.step} accessibilityLabel={`${STEP_LABEL[step.id]}: ${step.status}`}>
      <AppText tone={mark.tone} style={styles.glyph}>
        {mark.glyph}
      </AppText>
      <AppText
        variant="ui"
        tone={step.status === 'pending' || step.status === 'skipped' ? 'faint' : 'ink'}>
        {STEP_LABEL[step.id]}
      </AppText>
    </View>
  );
}

export default function EditServerScreen() {
  const { colors, type } = useAppTheme();
  const params = useLocalSearchParams<{
    id?: string;
    url?: string;
    token?: string;
    focus?: string;
  }>();
  const { servers } = useServers();
  const active = useActiveServer();
  const existing = useMemo(
    () => servers.find((s) => s.id === params.id) ?? null,
    [servers, params.id],
  );

  const [name, setName] = useState(existing?.name ?? '');
  const [url, setUrl] = useState(existing?.url ?? params.url ?? '');
  const [token, setToken] = useState('');
  const [steps, setSteps] = useState<ValidationStep[] | null>(null);
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showTailscale, setShowTailscale] = useState(false);

  const risk = useMemo(() => {
    try {
      return url.trim() ? transportRisk(url) : null;
    } catch {
      return null;
    }
  }, [url]);
  const tailnet = !!url.trim() && isTailnet(url);
  const urlError = useMemo(() => {
    if (!url.trim()) return null;
    try {
      normalizeServerUrl(url);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }, [url]);

  const save = async (
    validated: ValidationResult | null,
    tokenToSave: string,
    allowInsecure: boolean,
  ) => {
    if (existing) {
      await serverStore.update(existing.id, {
        name,
        url: validated?.url ?? url,
        allowInsecure,
        ...(tokenToSave ? { token: tokenToSave } : {}),
      });
      await serverStore.setActive(existing.id);
    } else {
      await serverStore.add({
        name,
        url: validated?.url ?? url,
        token: tokenToSave,
        allowInsecure,
      });
    }
    if (active.status === 'ready') active.clearSignedOut();
    router.dismissAll();
    router.replace('/sessions');
  };

  /** Runs `then(allowInsecure)`, first asking for consent when the token would go over public http. */
  const withConsent = (then: (allowInsecure: boolean) => void) => {
    if (risk !== 'cleartext_public') return then(false);
    Alert.alert(
      'Send the token unencrypted?',
      'This address uses http over a public network. Anyone on the way can read the access token and use your server.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Send anyway', style: 'destructive', onPress: () => then(true) },
      ],
    );
  };
  const test = () => withConsent((allowInsecure) => void run(allowInsecure));

  const run = async (allowInsecure: boolean) => {
    setBusy(true);
    setResult(null);
    try {
      const tokenToTest =
        token.trim() || (existing ? ((await serverStore.getToken(existing.id)) ?? '') : '');
      const r = await validateServer(url, tokenToTest, {
        allowInsecure,
        createSocket: nativeSocketFactory,
        onStep: setSteps,
      });
      setResult(r);
      if (r.ok) await save(r, token.trim(), allowInsecure);
    } catch (e) {
      setResult({
        ok: false,
        url,
        risk: 'secure',
        liveUpdates: false,
        failure: 'error',
        steps: [],
      });
      setSteps(null);
      console.warn('Test and save failed:', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const canTest = !!url.trim() && !urlError && (!!token.trim() || !!existing) && !busy;
  const failure = result && !result.ok && result.failure ? FAILURE[result.failure] : null;

  return (
    <AvoidKeyboard style={styles.flex}>
      <Stack.Screen options={{ title: existing ? 'Edit server' : 'Add server' }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.page}>
        <View style={styles.field}>
          <AppText variant="meta" tone="muted">
            Name (optional)
          </AppText>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Home server"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Name"
            style={[styles.input, type.body, { backgroundColor: colors.paper, color: colors.ink }]}
          />
        </View>

        <View style={styles.field}>
          <AppText variant="meta" tone="muted">
            Server address
          </AppText>
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="https://my-server.tailnet.ts.net"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Server address"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            keyboardType="url"
            textContentType="URL"
            style={[styles.input, type.body, { backgroundColor: colors.paper, color: colors.ink }]}
          />
          <AppText variant="meta" tone={urlError ? 'danger' : 'faint'}>
            {urlError ??
              'Include the port if it is not 80 or 443, for example http://192.168.1.20:8765'}
          </AppText>
        </View>

        <Button
          title={showTailscale ? 'Hide Tailscale help' : 'Using Tailscale?'}
          variant="plain"
          onPress={() => setShowTailscale((s) => !s)}
          style={styles.left}
        />
        {showTailscale ? (
          <View style={[styles.help, { backgroundColor: colors.paper }]}>
            <AppText variant="ui" tone="muted">
              Put this phone and the server on the same tailnet, then on the server run:
            </AppText>
            <AppText variant="mono" selectable style={{ fontFamily: fonts.mono }}>
              tailscale serve --bg 8765
            </AppText>
            <AppText variant="ui" tone="muted">
              It prints an https address such as https://my-server.tail1234.ts.net. Enter that here:
              the connection is encrypted with a real certificate. Without HTTPS certificates, use
              the server&apos;s Tailscale IP instead, for example http://100.101.102.103:8765.
            </AppText>
          </View>
        ) : null}

        {tailnet ? (
          <Banner
            tone="accent"
            title="Tailscale address"
            body="Keep the Tailscale VPN switched on on this phone; the address only works while it is on."
          />
        ) : null}

        {params.url && !existing ? (
          <Banner
            tone="accent"
            title="Opened from a link"
            body="Check that this is your server's address before you enter its token."
          />
        ) : null}

        {risk === 'cleartext_public' ? (
          <Banner
            tone="warn"
            title="Not encrypted"
            body="This is an http address on a public network: the access token and everything you send can be read on the way. Use https, or connect over a VPN such as Tailscale."
          />
        ) : null}

        <SecretField
          label={existing ? 'Access token (leave empty to keep the saved one)' : 'Access token'}
          value={token}
          onChangeText={setToken}
          placeholder="Paste the server's token"
          autoFocus={params.focus === 'token'}
        />
        <Button
          title={showHelp ? 'Hide help' : 'Where do I find my token?'}
          variant="plain"
          onPress={() => setShowHelp((s) => !s)}
          style={styles.left}
        />
        {showHelp ? (
          <AppText variant="ui" tone="muted">
            The token is the server&apos;s COWORKER_API_TOKEN. Set it to a fixed value when you
            start the server (for example the output of `openssl rand -hex 32`), then paste the same
            value here. Without a fixed token the server makes a new one on every start, and the app
            is signed out each time.
          </AppText>
        ) : null}

        <Button title="Test and save" onPress={test} disabled={!canTest} loading={busy} />

        {steps ? (
          <View
            style={[styles.checklist, { backgroundColor: colors.panel, borderColor: colors.line }]}>
            {steps.map((s) => (
              <StepRow key={s.id} step={s} />
            ))}
          </View>
        ) : null}

        {failure ? <Banner tone="danger" title={failure.title} body={failure.body} /> : null}
        {result?.failure === 'unreachable' ? (
          <Button
            title="Save anyway"
            variant="secondary"
            accessibilityHint="Saves the server without checking it, for a server that is asleep right now."
            onPress={() =>
              withConsent((allowInsecure) => void save(null, token.trim(), allowInsecure))
            }
            disabled={!token.trim() && !existing}
          />
        ) : null}
      </ScrollView>
    </AvoidKeyboard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: space.lg, gap: space.lg },
  field: { gap: space.xs },
  input: {
    minHeight: hitTarget,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  checklist: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.sm,
  },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  glyph: { width: 20, textAlign: 'center' },
  left: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  help: { borderRadius: radius.md, padding: space.md, gap: space.sm },
});
