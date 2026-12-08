import { Stack } from 'expo-router';

export default function AutomationsLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Automations', headerLargeTitle: true }} />
    </Stack>
  );
}
