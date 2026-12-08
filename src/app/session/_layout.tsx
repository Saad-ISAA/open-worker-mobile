import { Stack } from 'expo-router';

import { useAppTheme } from '@/theme/theme-provider';

/** A session opens over the tabs, so the composer has the whole bottom edge. */
export default function SessionLayout() {
  const { colors } = useAppTheme();
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.accent,
        headerStyle: { backgroundColor: colors.chrome },
        headerTitleStyle: { color: colors.ink },
        contentStyle: { backgroundColor: colors.canvas },
      }}>
      <Stack.Screen name="[id]" options={{ title: 'Session', headerBackTitle: 'Sessions' }} />
      <Stack.Screen name="new" options={{ title: 'New session', presentation: 'modal' }} />
      <Stack.Screen name="files" options={{ title: 'Files' }} />
      <Stack.Screen name="file" options={{ title: 'File' }} />
    </Stack>
  );
}
