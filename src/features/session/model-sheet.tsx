import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { AppText, Skeleton } from '@/components/ui';
import { getModelSettings, modelLabel, type ModelSettings } from '@/features/models/api';
import { useActiveServer } from '@/features/servers/active-server';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, space } from '@/theme/tokens';

/**
 * Switches the session's model, like the desktop composer's model menu. The list is the
 * server's selectable models (Settings > Models and keys adds more); the change applies from
 * the next message.
 */
export function ModelSheet({
  visible,
  current,
  onPick,
  onClose,
}: {
  visible: boolean;
  current?: string;
  onPick: (model: string) => void;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const [settings, setSettings] = useState<ModelSettings | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible || !client) return;
    let alive = true;
    getModelSettings(client)
      .then((s) => alive && (setSettings(s), setFailed(false)))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [visible, client]);

  const models = settings?.models ?? [];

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
              Model
            </AppText>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8} style={styles.done}>
              <AppText tone="accent" variant="ui" style={styles.medium}>
                Done
              </AppText>
            </Pressable>
          </View>
          <AppText variant="meta" tone="muted" style={styles.hint}>
            Applies from your next message in this session.
          </AppText>
          <ScrollView style={styles.list}>
            {settings === null && !failed ? (
              <View style={styles.loading}>
                <Skeleton height={44} />
                <Skeleton height={44} />
              </View>
            ) : failed ? (
              <AppText tone="muted" style={styles.hint}>
                Couldn’t load the server’s models.
              </AppText>
            ) : (
              models.map((m) => {
                const selected = m === current;
                return (
                  <Pressable
                    key={m}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${modelLabel(settings ?? undefined, m)}${m === settings?.model ? ', server default' : ''}`}
                    onPress={() => {
                      if (!selected) onPick(m);
                      onClose();
                    }}
                    style={({ pressed }) => [
                      styles.row,
                      { borderTopColor: colors.line },
                      selected && { backgroundColor: colors.accentSoft },
                      pressed && { backgroundColor: colors.chromePressed },
                    ]}>
                    <View style={styles.flex}>
                      <AppText numberOfLines={1} style={styles.medium}>
                        {modelLabel(settings ?? undefined, m)}
                      </AppText>
                      {m === settings?.model ? (
                        <AppText variant="meta" tone="muted" numberOfLines={1}>
                          Server default
                        </AppText>
                      ) : null}
                    </View>
                    {selected ? <Icon name="check" size={18} color={colors.accent} /> : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onClose();
              router.push('/settings/models');
            }}
            style={[styles.manage, { borderTopColor: colors.line }]}>
            <Icon name="settings" size={18} color={colors.accent} />
            <AppText tone="accent" style={styles.medium}>
              Models and keys
            </AppText>
          </Pressable>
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
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl - 4 },
  done: { minHeight: hitTarget, justifyContent: 'center' },
  hint: { paddingHorizontal: space.xl - 4, paddingBottom: space.md },
  loading: { padding: space.lg, gap: space.sm },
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
  manage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl - 4,
    paddingTop: space.md,
    minHeight: hitTarget,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
