import { router } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { ListRow, Section } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { space } from '@/theme/tokens';

export default function MoreScreen() {
  const active = useActiveServer();
  const server = active.status === 'ready' ? active.server : null;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.page}>
      <Section title="Server">
        <ListRow
          title={server?.name ?? 'No server'}
          subtitle={server ? server.url : 'Add a server to get started'}
          onPress={() => router.push('/connect')}
          last
        />
      </Section>
      <Section title="Settings">
        <ListRow
          title="Models and keys"
          subtitle="Providers, API keys and the default model on this server"
          onPress={() => router.push('/settings/models')}
          last
        />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg },
});
