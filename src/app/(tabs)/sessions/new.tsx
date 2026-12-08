import { Stack } from 'expo-router';

import { PlaceholderScreen } from '@/components/placeholder-screen';

/** New session (coworker, folder, first message) is built with the session screen. */
export default function NewSessionScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'New session' }} />
      <PlaceholderScreen title="New session" body="Choose a coworker and a folder to start." />
    </>
  );
}
