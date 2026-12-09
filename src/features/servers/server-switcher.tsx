import { isTailnet, transportRisk } from '@openworker-mobile/protocol';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { fonts, hitTarget, radius, space } from '@/theme/tokens';

import type { ServerRecord } from './server-store';
import { serverStore } from './storage';
import { useProbe, type ProbeStatus } from './use-probe';
import { useServers } from './use-servers';

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

const PROBE_LABEL: Record<ProbeStatus, string> = {
  checking: 'Checking…',
  ok: 'Connected',
  rejected: 'Token rejected',
  unreachable: 'Not reachable',
};

function useDotColor(probe: ProbeStatus): string {
  const { colors } = useAppTheme();
  return {
    checking: colors.lineStrong,
    ok: colors.okDot,
    rejected: colors.warnInk,
    unreachable: colors.lineStrong,
  }[probe];
}

/** The home screen's server row: name, address and status; opens the switcher. */
export function ServerSwitcherButton({ server }: { server: ServerRecord }) {
  const { colors } = useAppTheme();
  const probe = useProbe(server);
  const dot = useDotColor(probe);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Server ${server.name}, ${PROBE_LABEL[probe]}`}
        accessibilityHint="Switch or manage servers"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.button,
          {
            borderColor: colors.line,
            backgroundColor: pressed ? colors.chromePressed : colors.panel,
          },
        ]}>
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <AppText variant="ui" style={styles.buttonName} numberOfLines={1}>
          {server.name}
        </AppText>
        {/* A server named after its address shows it once. */}
        {server.name !== hostOf(server.url) ? (
          <AppText
            variant="meta"
            tone="faint"
            numberOfLines={1}
            style={[styles.buttonHost, { fontFamily: fonts.mono }]}>
            {hostOf(server.url)}
          </AppText>
        ) : (
          <View style={styles.buttonHost} />
        )}
        <Icon name="chevronDown" size={14} color={colors.faint} />
      </Pressable>
      <ServerSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SheetRow({
  server,
  active,
  onPick,
}: {
  server: ServerRecord;
  active: boolean;
  onPick: () => void;
}) {
  const { colors } = useAppTheme();
  const probe = useProbe(server);
  const dot = useDotColor(probe);
  const risk = transportRisk(server.url);
  const via = isTailnet(server.url) ? ' · Tailscale' : '';
  const note =
    risk === 'secure'
      ? `${PROBE_LABEL[probe]}${via}`
      : risk === 'private_network'
        ? `${PROBE_LABEL[probe]}${via} · not encrypted, private network`
        : `${PROBE_LABEL[probe]} · not encrypted`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${server.name}, ${note}${active ? ', active' : ''}`}
      accessibilityState={{ selected: active }}
      onPress={onPick}
      style={({ pressed }) => [
        styles.sheetRow,
        { borderTopColor: colors.line },
        active && { backgroundColor: colors.accentSoft },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <View style={styles.sheetRowText}>
        <AppText numberOfLines={1} style={styles.medium}>
          {server.name}
        </AppText>
        <AppText variant="meta" tone="muted" numberOfLines={1} style={{ fontFamily: fonts.mono }}>
          {server.url}
        </AppText>
        <AppText variant="meta" tone={risk === 'secure' ? 'faint' : 'warn'} numberOfLines={1}>
          {note}
        </AppText>
      </View>
      {active ? <Icon name="check" size={18} color={colors.accent} /> : null}
    </Pressable>
  );
}

/** Bottom sheet: pick the active server, add one, or open the full list. */
export function ServerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { servers, activeId } = useServers();

  const pick = async (id: string) => {
    onClose();
    if (id !== activeId) await serverStore.setActive(id);
  };
  const go = (href: '/connect' | '/connect/edit') => {
    onClose();
    router.push(href);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.panel, paddingBottom: insets.bottom + space.md },
          ]}>
          <View style={[styles.grabber, { backgroundColor: colors.lineStrong }]} />
          <View style={styles.sheetHead}>
            <AppText variant="heading" style={styles.flex} accessibilityRole="header">
              Servers
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              hitSlop={8}
              style={styles.headButton}>
              <AppText tone="accent" variant="ui" style={styles.medium}>
                Done
              </AppText>
            </Pressable>
          </View>
          <ScrollView style={styles.list}>
            {servers.map((s) => (
              <SheetRow
                key={s.id}
                server={s}
                active={s.id === activeId}
                onPick={() => void pick(s.id)}
              />
            ))}
          </ScrollView>
          <View style={[styles.actions, { borderTopColor: colors.line }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => go('/connect/edit')}
              style={styles.action}>
              <Icon name="add" size={18} color={colors.accent} />
              <AppText tone="accent" style={styles.medium}>
                Add a server
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => go('/connect')}
              style={styles.action}>
              <Icon name="settings" size={18} color={colors.muted} />
              <AppText>Manage servers</AppText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  medium: { fontWeight: '500' },
  button: {
    minHeight: hitTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md + 2,
  },
  buttonName: { fontWeight: '500', flexShrink: 0, maxWidth: '45%' },
  buttonHost: { flex: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: space.sm,
    maxHeight: '80%',
  },
  grabber: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: space.sm },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xl - 4,
    paddingBottom: space.sm,
  },
  headButton: { minHeight: hitTarget, justifyContent: 'center' },
  list: { flexGrow: 0 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl - 4,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetRowText: { flex: 1, gap: 2 },
  actions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space.sm,
    paddingHorizontal: space.md,
  },
  action: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.sm,
  },
});
