import { Stack } from 'expo-router';

import { useAppTheme } from '@/theme/theme-provider';

export default function SettingsLayout() {
  const { colors } = useAppTheme();
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.accent,
        headerStyle: { backgroundColor: colors.chrome },
        headerTitleStyle: { color: colors.ink },
        contentStyle: { backgroundColor: colors.canvas },
      }}>
      <Stack.Screen name="models" options={{ title: 'Models and keys' }} />
      <Stack.Screen name="provider/[name]" options={{ title: 'Provider' }} />
      <Stack.Screen name="pick-model" options={{ title: 'Add a model' }} />
    </Stack>
  );
}
