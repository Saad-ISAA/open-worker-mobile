import { router, Stack } from 'expo-router';

import { BackButton } from '@/components/back-button';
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
      <Stack.Screen
        name="index"
        options={{
          title: 'Servers',
          headerLargeTitle: true,
          // From More there is a way back; on first launch this is the starting screen.
          headerLeft: () => (router.canGoBack() ? <BackButton fallback="/more" /> : null),
        }}
      />
      <Stack.Screen name="edit" options={{ title: 'Server' }} />
    </Stack>
  );
}
