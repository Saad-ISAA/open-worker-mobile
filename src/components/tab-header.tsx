import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

/**
 * The top bar of a tab (Inbox, Automations, More): a compact title on the chrome, like the
 * desktop's page titles, with at most one action. The Sessions tab has its own brand bar.
 */
export function TabHeader({
  title,
  meta,
  action,
  children,
}: {
  title: string;
  /** Short text beside the action, e.g. "3 waiting". */
  meta?: string;
  action?: { icon: IconName; label: string; onPress: () => void };
  /** Anything that belongs under the title, such as filters. */
  children?: ReactNode;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        {
          paddingTop: insets.top + space.sm,
          backgroundColor: colors.chrome,
          borderBottomColor: colors.line,
        },
      ]}>
      <View style={styles.row}>
        <AppText variant="title" accessibilityRole="header" style={styles.title}>
          {title}
        </AppText>
        {meta ? (
          <AppText variant="meta" tone="muted">
            {meta}
          </AppText>
        ) : null}
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={action.onPress}
            style={({ pressed }) => [
              styles.action,
              pressed && { backgroundColor: colors.chromePressed },
            ]}>
            <Icon name={action.icon} size={22} color={colors.accent} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: space.xl - 4,
    paddingBottom: space.md,
    gap: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: hitTarget },
  title: { flex: 1 },
  action: {
    width: hitTarget,
    height: hitTarget,
    borderRadius: radius.md + 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -space.sm,
  },
});
