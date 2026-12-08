import { Redirect, type Href } from 'expo-router';

import { useActiveServer } from '@/features/servers/active-server';

// Development only: EXPO_PUBLIC_DEV_START_ROUTE=/dev-gallery (for example) opens that screen
// at launch, for simulator runs where a deep link would need a confirmation tap.
const devStart = __DEV__ ? process.env.EXPO_PUBLIC_DEV_START_ROUTE : undefined;

export default function Index() {
  const active = useActiveServer();
  if (devStart) return <Redirect href={devStart as Href} />;
  if (active.status === 'loading') return null;
  if (active.status === 'none') return <Redirect href="/connect" />;
  return <Redirect href="/sessions" />;
}
