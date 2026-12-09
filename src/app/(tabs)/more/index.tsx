import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { TabHeader } from '@/components/tab-header';
import { AppText, ListRow, Section } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { useAppTheme } from '@/theme/theme-provider';
import { radius, space } from '@/theme/tokens';

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function RowIcon({ name }: { name: IconName }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.solid }]}>
      <Icon name={name} size={17} color={colors.muted} />
    </View>
  );
}

export default function MoreScreen() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const server = active.status === 'ready' ? active.server : null;
  const version = Constants.expoConfig?.version ?? '';
  return (
    <View style={[styles.fill, { backgroundColor: colors.chrome }]}>
      <TabHeader title="More" />
      <ScrollView contentContainerStyle={styles.page}>
        <Section title="Server">
          <ListRow
            leading={<RowIcon name="server" />}
            title={server?.name ?? 'No server'}
            subtitle={
              server
                ? server.name === hostOf(server.url)
                  ? 'Tap to manage servers'
                  : hostOf(server.url)
                : 'Add a server to get started'
            }
            onPress={() => router.push('/connect')}
            last
          />
        </Section>
        <Section title="Settings">
          <ListRow
            leading={<RowIcon name="key" />}
            title="Models and keys"
            subtitle="Providers, API keys and the default model"
            onPress={() => router.push('/settings/models')}
          />
          <ListRow
            leading={<RowIcon name="globe" />}
            title="Agent browser"
            subtitle="The page a coworker has open on the server"
            onPress={() => router.push('/settings/browser')}
            last
          />
        </Section>
        <View style={styles.about} accessible accessibilityLabel={`Open Worker Mobile ${version}`}>
          <Image
            source={require('@/assets/images/logo-mark.png')}
            style={styles.logo}
            accessibilityIgnoresInvertColors
          />
          <AppText variant="meta" tone="muted">
            Open Worker Mobile {version}
          </AppText>
          <AppText variant="meta" tone="faint" style={styles.center}>
            A community app for self-hosted OpenWorker servers.
          </AppText>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { padding: space.lg, gap: space.lg },
  tile: {
    width: 30,
    height: 30,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  about: { alignItems: 'center', gap: space.xs, paddingVertical: space.xl },
  logo: { width: 28, height: 28, marginBottom: space.xs, opacity: 0.9 },
  center: { textAlign: 'center' },
});
