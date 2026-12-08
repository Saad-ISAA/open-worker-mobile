import { Stack } from 'expo-router';

import { useAppTheme } from '@/theme/theme-provider';

export default function ConnectLayout() {
  const { colors } = useAppTheme();
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.accent,
        headerStyle: { backgroundColor: colors.chrome },
        headerTitleStyle: { color: colors.ink },
        contentStyle: { backgroundColor: colors.canvas },
      }}>
      <Stack.Screen name="index" options={{ title: 'Servers', headerLargeTitle: true }} />
      <Stack.Screen name="edit" options={{ title: 'Server' }} />
    </Stack>
  );
}
