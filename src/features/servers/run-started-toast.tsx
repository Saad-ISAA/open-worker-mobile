import { EventsSocket, type AutomationRunStarted } from '@openworker-mobile/protocol';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { nativeSocketFactory } from '@/features/servers/native-socket';
import { rememberLaunch } from '@/features/session/created-sessions';
import { visibleText } from '@/features/session/humanize';
import { useAppTheme } from '@/theme/theme-provider';
import { radius, space } from '@/theme/tokens';

const SHOW_MS = 5000;

/**
 * Listens to the server's app-wide events while the app is in the foreground and shows the
 * desktop's toast when a scheduled automation run starts, with a way to open it.
 */
export function RunStartedToast() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const [run, setRun] = useState<AutomationRunStarted['data'] | null>(null);

  useEffect(() => {
    if (!client) return;
    const socket = new EventsSocket({
      client,
      createSocket: nativeSocketFactory,
      onEvent: (e) => setRun(e.data),
    });
    if (AppState.currentState === 'active') socket.start();
    const sub = AppState.addEventListener('change', (s) =>
      s === 'active' ? socket.start() : socket.stop(),
    );
    return () => {
      sub.remove();
      socket.stop();
    };
  }, [client]);

  useEffect(() => {
    if (!run) return;
    const t = setTimeout(() => setRun(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [run]);

  if (!run) return null;
  const open = () => {
    rememberLaunch(run.session_id, {
      ...(run.workspace ? { workspace: run.workspace } : {}),
      ...(run.agent ? { agent: run.agent } : {}),
    });
    setRun(null);
    router.push({
      pathname: '/session/[id]',
      params: { id: run.session_id, title: run.task_title },
    });
  };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + space.sm }]}>
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          { backgroundColor: colors.panel, borderColor: colors.line, shadowColor: colors.ink },
        ]}>
        <Icon name="clock" size={18} color={colors.accent} />
        <View style={styles.text}>
          <AppText variant="ui" style={styles.medium} numberOfLines={1}>
            {visibleText(run.task_title)}
          </AppText>
          <AppText variant="meta" tone="muted">
            Scheduled run started
          </AppText>
        </View>
        <Pressable accessibilityRole="button" onPress={open} hitSlop={8}>
          <AppText tone="accent" variant="ui" style={styles.medium}>
            Open
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
          onPress={() => setRun(null)}
          hitSlop={8}>
          <Icon name="close" size={14} color={colors.faint} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    width: '100%',
    maxWidth: 480,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: { flex: 1, gap: space.xxs },
  medium: { fontWeight: '500' },
});
