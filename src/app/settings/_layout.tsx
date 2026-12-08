import { Stack } from 'expo-router';

import { BackButton } from '@/components/back-button';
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
      <Stack.Screen
        name="models"
        options={{ title: 'Models and keys', headerLeft: () => <BackButton fallback="/more" /> }}
      />
      <Stack.Screen name="provider/[name]" options={{ title: 'Provider' }} />
      <Stack.Screen name="pick-model" options={{ title: 'Add a model' }} />
      <Stack.Screen
        name="browser"
        options={{ title: 'Agent browser', headerLeft: () => <BackButton fallback="/more" /> }}
      />
    </Stack>
  );
}
