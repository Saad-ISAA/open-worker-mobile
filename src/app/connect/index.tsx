import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Button, EmptyState, Section } from '@/components/ui';
import type { ServerRecord } from '@/features/servers/server-store';
import { serverStore } from '@/features/servers/storage';
import { useProbe, type ProbeStatus } from '@/features/servers/use-probe';
import { useServers } from '@/features/servers/use-servers';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, space } from '@/theme/tokens';

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

const PROBE_LABEL: Record<ProbeStatus, string> = {
  checking: 'Checking…',
  ok: 'Connected',
  rejected: 'Token rejected',
  unreachable: 'Not reachable',
};

function ServerRow({
  server,
  active,
  last,
}: {
  server: ServerRecord;
  active: boolean;
  last: boolean;
}) {
  const { colors } = useAppTheme();
  const probe = useProbe(server);
  const dot = {
    checking: colors.faint,
    ok: colors.okDot,
    rejected: colors.warnInk,
    unreachable: colors.faint,
  }[probe];

  const open = async () => {
    await serverStore.setActive(server.id);
    router.replace('/sessions');
  };
  const more = () =>
    Alert.alert(server.name, hostOf(server.url), [
      {
        text: 'Edit',
        onPress: () => router.push({ pathname: '/connect/edit', params: { id: server.id } }),
      },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          Alert.alert(
            `Remove ${server.name}?`,
            'The access token is deleted from this phone. Nothing changes on the server.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Remove',
                style: 'destructive',
                onPress: () => serverStore.remove(server.id),
              },
            ],
          ),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${server.name}, ${PROBE_LABEL[probe]}${active ? ', active' : ''}`}
      accessibilityHint="Opens this server. Long press for edit and remove."
      onPress={open}
      onLongPress={more}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <View style={styles.rowText}>
        <AppText numberOfLines={1}>{server.name}</AppText>
        <AppText variant="meta" tone="muted" numberOfLines={1}>
          {hostOf(server.url)} · {PROBE_LABEL[probe]}
        </AppText>
      </View>
      {active ? (
        <AppText tone="accent" variant="ui">
          Active
        </AppText>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`More for ${server.name}`}
        onPress={more}
        hitSlop={8}>
        <AppText tone="accent">•••</AppText>
      </Pressable>
    </Pressable>
  );
}

export default function ServersScreen() {
  const { colors } = useAppTheme();
  const { servers, activeId, loaded } = useServers();
  const add = () => router.push('/connect/edit');

  if (loaded && servers.length === 0) {
    return (
      <View style={[styles.empty, { backgroundColor: colors.canvas }]}>
        <EmptyState
          title="Connect to your OpenWorker server"
          body="Enter the address of a server you run, and its access token."
          action={{ label: 'Add server', onPress: add }}
        />
      </View>
    );
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.page}>
      <Section footer="Long press a server to edit or remove it.">
        {servers.map((s, i) => (
          <ServerRow
            key={s.id}
            server={s}
            active={s.id === activeId}
            last={i === servers.length - 1}
          />
        ))}
      </Section>
      <Button title="Add server" variant="secondary" onPress={add} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg },
  empty: { flex: 1, justifyContent: 'center' },
  row: {
    minHeight: hitTarget + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  rowText: { flex: 1, gap: space.xxs },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
