import { Redirect, router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect, useMemo } from 'react';

import { listAutomations } from '@/features/automations/api';
import { RunStartedToast } from '@/features/servers/run-started-toast';
import { useActiveServer } from '@/features/servers/active-server';
import { listSessions } from '@/features/sessions/api';
import { waitingCount } from '@/features/sessions/list-model';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';

/** The four top-level areas (docs/map/01 §2.4): Sessions, Inbox, Automations, More. */
export default function TabsLayout() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const signedOut = active.status === 'ready' && active.signedOut;
  const client = active.status === 'ready' ? active.client : null;
  // Inbox badge: every prompt waiting on a session, inline or parked (sessions[].attention).
  const fetcher = useMemo(() => (client ? () => listSessions(client) : null), [client]);
  const { data: sessions } = usePolled(fetcher, 10_000);
  const waiting = sessions ? waitingCount(sessions) : 0;
  // Automations badge: runs that finished since the person last opened that automation.
  const autoFetcher = useMemo(() => (client ? () => listAutomations(client) : null), [client]);
  const { data: automations } = usePolled(autoFetcher, 30_000);
  const unseen = (automations ?? []).reduce((n, a) => n + (a.unseen_runs ?? 0), 0);

  // A 401 from the active server raises the signed-out gate over the tabs.
  useEffect(() => {
    if (signedOut) router.push('/signed-out');
  }, [signedOut]);

  if (active.status === 'none') return <Redirect href="/connect" />;

  return (
    <>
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
          {waiting > 0 ? (
            <NativeTabs.Trigger.Badge>{String(waiting)}</NativeTabs.Trigger.Badge>
          ) : null}
          <NativeTabs.Trigger.Icon sf="tray" md="inbox" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="automations">
          <NativeTabs.Trigger.Label>Automations</NativeTabs.Trigger.Label>
          {unseen > 0 ? (
            <NativeTabs.Trigger.Badge>{String(unseen)}</NativeTabs.Trigger.Badge>
          ) : null}
          <NativeTabs.Trigger.Icon sf="clock.arrow.circlepath" md="schedule" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="more">
          <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="ellipsis.circle" md="more_horiz" />
        </NativeTabs.Trigger>
      </NativeTabs>
      <RunStartedToast />
    </>
  );
}
