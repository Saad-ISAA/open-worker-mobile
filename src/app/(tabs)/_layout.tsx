import { Redirect, router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect } from 'react';

import { useActiveServer } from '@/features/servers/active-server';
import { useAppTheme } from '@/theme/theme-provider';

/** The four top-level areas (docs/map/01 §2.4): Sessions, Inbox, Automations, More. */
export default function TabsLayout() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const signedOut = active.status === 'ready' && active.signedOut;

  // A 401 from the active server raises the signed-out gate over the tabs.
  useEffect(() => {
    if (signedOut) router.push('/signed-out');
  }, [signedOut]);

  if (active.status === 'none') return <Redirect href="/connect" />;

  return (
    <NativeTabs
      backgroundColor={colors.chrome}
      indicatorColor={colors.accentSoft}
      tintColor={colors.accent}
      labelStyle={{ selected: { color: colors.accent } }}>
      <NativeTabs.Trigger name="sessions">
        <NativeTabs.Trigger.Label>Sessions</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right" md="forum" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox">
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="tray" md="inbox" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="automations">
        <NativeTabs.Trigger.Label>Automations</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="clock.arrow.circlepath" md="schedule" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ellipsis.circle" md="more_horiz" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
