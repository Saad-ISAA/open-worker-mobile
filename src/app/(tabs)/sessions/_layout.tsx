import { Stack } from 'expo-router';

export default function SessionsLayout() {
  return (
    <Stack>
      {/* The home screen draws its own brand bar (logo, server switcher, search). */}
      <Stack.Screen name="index" options={{ title: 'Sessions', headerShown: false }} />
    </Stack>
  );
}
