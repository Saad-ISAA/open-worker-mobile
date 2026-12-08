import { Stack } from 'expo-router';

import { useAppTheme } from '@/theme/theme-provider';

export default function AutomationLayout() {
  const { colors } = useAppTheme();
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.accent,
        headerStyle: { backgroundColor: colors.chrome },
        headerTitleStyle: { color: colors.ink },
        contentStyle: { backgroundColor: colors.canvas },
      }}>
      <Stack.Screen name="[id]" options={{ title: 'Automation', headerBackTitle: 'Automations' }} />
      <Stack.Screen name="edit" options={{ title: 'Automation', presentation: 'modal' }} />
    </Stack>
  );
}
