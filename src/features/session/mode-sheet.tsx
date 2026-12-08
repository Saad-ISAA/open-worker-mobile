import type { SelectableMode } from '@openworker-mobile/protocol';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AppText, Toggle } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, space } from '@/theme/tokens';

import { canonicalMode, modeOptions, type ModeOption } from './modes';

/** The composer's permission menu, as on the desktop. Bypass asks for confirmation first. */
type Attendance = 'attended' | 'inbox' | 'auto';

function confirmThen(title: string, body: string, action: string, then: () => void) {
  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, onPress: then },
  ]);
}

export function ModeSheet({
  visible,
  sessionId,
  current,
  onPick,
  onClose: onCloseProp,
}: {
  visible: boolean;
  sessionId: string;
  current?: string;
  onPick: (mode: SelectableMode) => void;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const [autoApprove, setAutoApprove] = useState(false);
  const [attendance, setAttendanceState] = useState<Attendance | null>(null);
  const path = `/v1/sessions/${encodeURIComponent(sessionId)}/unattended`;

  useEffect(() => {
    if (!visible || !client) return;
    let alive = true;
    client
      .get<{ auto_approve?: boolean }>('/v1/settings')
      .then((s) => alive && setAutoApprove(s.auto_approve === true))
      .catch(() => alive && setAutoApprove(false));
    client
      .get<{ attendance?: string; unattended?: boolean }>(path)
      .then((r) => {
        if (!alive) return;
        const a = r.attendance;
        setAttendanceState(a === 'inbox' || a === 'auto' ? a : r.unattended ? 'inbox' : 'attended');
      })
      .catch(() => alive && setAttendanceState(null));
    return () => {
      alive = false;
    };
  }, [visible, client, path]);

  // Like the desktop: the Inbox switch is "unattended" (inbox or auto), and "answer for me"
  // is the auto value. The server records every change.
  const setAttendance = async (value: Attendance) => {
    if (!client) return;
    const before = attendance;
    setAttendanceState(value);
    try {
      await client.post(path, { attendance: value });
    } catch {
      setAttendanceState(before);
    }
  };

  // Fail closed: the gated option is hidden again whenever the sheet closes, so it shows
  // only after this opening's settings read says it may.
  const onClose = () => {
    setAutoApprove(false);
    onCloseProp();
  };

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
            {attendance !== null ? (
              <View style={[styles.away, { borderTopColor: colors.line }]}>
                <AppText variant="label" tone="faint">
                  While you’re away
                </AppText>
                <View style={styles.toggleRow}>
                  <View style={styles.flex}>
                    <AppText>Send approvals to the Inbox</AppText>
                    <AppText variant="meta" tone="muted">
                      When a run is unattended, approval asks go to the Inbox.
                    </AppText>
                  </View>
                  <Toggle
                    value={attendance !== 'attended'}
                    onValueChange={(on) =>
                      on
                        ? confirmThen(
                            'Send approvals to the Inbox?',
                            'This session’s approval asks will wait in the Inbox instead of here.',
                            'Send to Inbox',
                            () => void setAttendance('inbox'),
                          )
                        : void setAttendance('attended')
                    }
                    accessibilityLabel="Send approvals to the Inbox"
                  />
                </View>
                <View style={styles.toggleRow}>
                  <View style={styles.flex}>
                    <AppText>Answer for me while I’m away</AppText>
                    <AppText variant="meta" tone="muted">
                      Questions get a safe default answer and requests are answered by rule;
                      anything only you could approve is refused.
                    </AppText>
                  </View>
                  <Toggle
                    value={attendance === 'auto'}
                    onValueChange={(on) =>
                      on
                        ? confirmThen(
                            'Answer for you while you’re away?',
                            'Questions get a safe default answer and requests are answered by rule; anything only you could approve is refused. Every answer is recorded.',
                            'Answer for me',
                            () => void setAttendance('auto'),
                          )
                        : void setAttendance('attended')
                    }
                    accessibilityLabel="Answer for me while I'm away"
                  />
                </View>
              </View>
            ) : null}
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
  away: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.xl - 4,
    paddingTop: space.md,
    gap: space.md,
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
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
