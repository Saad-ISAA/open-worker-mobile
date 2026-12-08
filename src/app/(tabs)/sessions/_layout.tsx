import { Stack } from 'expo-router';

export default function SessionsLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Sessions', headerLargeTitle: true }} />
      <Stack.Screen name="[id]" options={{ title: 'Session' }} />
      <Stack.Screen name="new" options={{ title: 'New session', presentation: 'modal' }} />
    </Stack>
  );
}
