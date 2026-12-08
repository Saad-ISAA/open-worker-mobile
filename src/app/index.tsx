import { Redirect, type Href } from 'expo-router';

// Development only: EXPO_PUBLIC_DEV_START_ROUTE=/dev-gallery (for example) opens that screen
// at launch, for simulator runs where a deep link would need a confirmation tap.
const devStart = __DEV__ ? process.env.EXPO_PUBLIC_DEV_START_ROUTE : undefined;

export default function Index() {
  return <Redirect href={(devStart || '/sessions') as Href} />;
}
