import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, Button } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { useAppTheme } from '@/theme/theme-provider';
import { space } from '@/theme/tokens';

/** Shown when the active server answers 401: its token changed or was rotated. */
export default function SignedOutScreen() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const server = active.status === 'ready' ? active.server : null;
  return (
    <View style={[styles.page, { backgroundColor: colors.canvas }]} accessibilityRole="alert">
      <AppText variant="title" style={styles.center}>
        Signed out of the server
      </AppText>
      <AppText tone="muted" style={styles.center}>
        {server ? `${server.name} ` : 'The server '}no longer accepts this token. This usually means
        the server restarted and made a new one.
      </AppText>
      <Button
        title="Update token"
        onPress={() =>
          server &&
          router.replace({ pathname: '/connect/edit', params: { id: server.id, focus: 'token' } })
        }
        style={styles.button}
      />
      <Button
        title="Switch server"
        variant="secondary"
        onPress={() => router.replace('/connect')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md },
  center: { textAlign: 'center' },
  button: { marginTop: space.lg },
});
