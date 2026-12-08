import type { SelectableMode } from '@openworker-mobile/protocol';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, space } from '@/theme/tokens';

import { canonicalMode, modeOptions, type ModeOption } from './modes';

/** The composer's permission menu, as on the desktop. Bypass asks for confirmation first. */
export function ModeSheet({
  visible,
  current,
  onPick,
  onClose,
}: {
  visible: boolean;
  current?: string;
  onPick: (mode: SelectableMode) => void;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const [autoApprove, setAutoApprove] = useState(false);

  useEffect(() => {
    if (!visible || !client) return;
    let alive = true;
    client
      .get<{ auto_approve?: boolean }>('/v1/settings')
      .then((s) => alive && setAutoApprove(s.auto_approve === true))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [visible, client]);

  const now = canonicalMode(current);
  const choose = (o: ModeOption) => {
    if (o.value === now) return onClose();
    if (!o.caution) {
      onPick(o.value);
      return onClose();
    }
    Alert.alert(
      'Bypass approvals?',
      'The coworker will run edits and commands without asking you first. Basic safety checks stay on.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Bypass approvals',
          style: 'destructive',
          onPress: () => {
            onPick(o.value);
            onClose();
          },
        },
      ],
    );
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
          <View style={styles.head}>
            <AppText variant="heading" style={styles.flex} accessibilityRole="header">
              Permissions
            </AppText>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8} style={styles.done}>
              <AppText tone="accent" variant="ui" style={styles.medium}>
                Done
              </AppText>
            </Pressable>
          </View>
          <ScrollView style={styles.list}>
            {modeOptions(autoApprove).map((o) => {
              const selected = o.value === now;
              return (
                <Pressable
                  key={o.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${o.label}. ${o.description}`}
                  onPress={() => choose(o)}
                  style={({ pressed }) => [
                    styles.row,
                    { borderTopColor: colors.line },
                    selected && { backgroundColor: colors.accentSoft },
                    pressed && { backgroundColor: colors.chromePressed },
                  ]}>
                  <View style={styles.flex}>
                    <AppText
                      style={styles.medium}
                      tone={o.caution ? 'warn' : 'ink'}
                      numberOfLines={1}>
                      {o.caution ? '⚠︎ ' : ''}
                      {o.label}
                    </AppText>
                    <AppText variant="meta" tone="muted">
                      {o.description}
                    </AppText>
                  </View>
                  {selected ? <Icon name="check" size={18} color={colors.accent} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  medium: { fontWeight: '500' },
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: space.sm,
    maxHeight: '80%',
  },
  grabber: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: space.sm },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xl - 4,
    paddingBottom: space.sm,
  },
  done: { minHeight: hitTarget, justifyContent: 'center' },
  list: { flexGrow: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl - 4,
    paddingVertical: space.md,
    minHeight: hitTarget + 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
