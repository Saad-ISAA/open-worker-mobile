import { Stack, useLocalSearchParams } from 'expo-router';

import { PlaceholderScreen } from '@/components/placeholder-screen';

/** The live session screen (transcript, composer, cards) is built next. */
export default function SessionScreen() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: title || 'Session' }} />
      <PlaceholderScreen title={title || 'Session'} body={`Session ${id}`} />
    </>
  );
}
