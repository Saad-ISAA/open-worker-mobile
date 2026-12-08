// Base components on the design tokens. Every text style comes from the type scale, so the
// in-app text size and the OS font scale both apply.

import { useEffect, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Reanimated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useAppTheme } from '@/theme/theme-provider';
import { fonts, hitTarget, radius, space, type TypeScale } from '@/theme/tokens';

// -- Text ---------------------------------------------------------------------

type Tone = 'ink' | 'muted' | 'faint' | 'accent' | 'ok' | 'warn' | 'danger' | 'teal';

export function AppText({
  variant = 'body',
  tone = 'ink',
  style,
  children,
  numberOfLines,
  selectable,
  accessibilityRole,
}: {
  variant?: keyof TypeScale;
  tone?: Tone;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  selectable?: boolean;
  accessibilityRole?: 'header' | 'text';
}) {
  const { colors, type } = useAppTheme();
  const color = {
    ink: colors.ink,
    muted: colors.muted,
    faint: colors.faint,
    accent: colors.accent,
    ok: colors.ok,
    warn: colors.warnInk,
    danger: colors.danger,
    teal: colors.tealInk,
  }[tone];
  return (
    <Text
      numberOfLines={numberOfLines}
      selectable={selectable}
      accessibilityRole={accessibilityRole}
      style={[type[variant], variant === 'mono' && { fontFamily: fonts.mono }, { color }, style]}>
      {children}
    </Text>
  );
}

// -- Button -------------------------------------------------------------------

export type ButtonVariant = 'primary' | 'secondary' | 'plain' | 'danger';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  accessibilityHint,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, type } = useAppTheme();
  const fill = {
    primary: colors.accent,
    secondary: colors.paper,
    plain: 'transparent',
    danger: colors.dangerSoft,
  }[variant];
  const ink = {
    primary: colors.onAccent,
    secondary: colors.ink,
    plain: colors.accent,
    danger: colors.danger,
  }[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      accessibilityHint={accessibilityHint}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill, opacity: inactive ? 0.5 : pressed ? 0.75 : 1 },
        variant === 'secondary' && {
          borderColor: colors.lineStrong,
          borderWidth: StyleSheet.hairlineWidth,
        },
        style,
      ]}>
      {loading ? <ActivityIndicator color={ink} /> : null}
      <Text style={[type.ui, { color: ink, fontWeight: '600' }]}>{title}</Text>
    </Pressable>
  );
}

// -- Section and rows ---------------------------------------------------------

export function Section({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="label" tone="muted" style={styles.sectionTitle}>
          {title}
        </AppText>
      ) : null}
      <View
        style={[styles.sectionBody, { backgroundColor: colors.panel, borderColor: colors.line }]}>
        {children}
      </View>
      {footer ? (
        <AppText variant="meta" tone="faint" style={styles.sectionFooter}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  destructive,
  last,
}: {
  title: string;
  subtitle?: string;
  /** An icon or tile before the text. */
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  last?: boolean;
}) {
  const { colors } = useAppTheme();
  const body = (
    <View
      style={[
        styles.row,
        !last && { borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
      ]}>
      {leading}
      <View style={styles.rowText}>
        <AppText tone={destructive ? 'danger' : 'ink'} numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => pressed && { backgroundColor: colors.chromePressed }}>
      {body}
    </Pressable>
  );
}

// -- Badge and chip -----------------------------------------------------------

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'teal';

function toneColors(c: ReturnType<typeof useAppTheme>['colors'], tone: BadgeTone) {
  return {
    neutral: { bg: c.paper, fg: c.muted },
    accent: { bg: c.accentSoft, fg: c.accent },
    ok: { bg: c.okSoft, fg: c.ok },
    warn: { bg: c.warnSoft, fg: c.warnInk },
    danger: { bg: c.dangerSoft, fg: c.danger },
    teal: { bg: c.tealSoft, fg: c.tealInk },
  }[tone];
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const { colors, type } = useAppTheme();
  const t = toneColors(colors, tone);
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text style={[type.label, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  const { colors, type } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.accentSoft : colors.panel,
          borderColor: selected ? colors.accent : colors.lineStrong,
        },
      ]}>
      <Text style={[type.meta, { color: selected ? colors.accent : colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

// -- Segmented control --------------------------------------------------------

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  accessibilityLabel?: string;
}) {
  const { colors, type } = useAppTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.segmented, { backgroundColor: colors.paper }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, on && { backgroundColor: colors.panel }]}>
            <Text
              style={[
                type.ui,
                { color: on ? colors.ink : colors.muted, fontWeight: on ? '600' : '400' },
              ]}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// -- Banner, empty and error states --------------------------------------------

export function Banner({
  tone = 'accent',
  title,
  body,
  action,
}: {
  tone?: BadgeTone;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
}) {
  const { colors, type } = useAppTheme();
  const t = toneColors(colors, tone);
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: t.bg }]}>
      <View style={styles.rowText}>
        <Text style={[type.ui, { color: t.fg, fontWeight: '600' }]}>{title}</Text>
        {body ? <Text style={[type.meta, { color: colors.ink }]}>{body}</Text> : null}
      </View>
      {action ? <Button title={action.label} variant="plain" onPress={action.onPress} /> : null}
    </View>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.state}>
      <AppText variant="heading" style={styles.center}>
        {title}
      </AppText>
      {body ? (
        <AppText tone="muted" style={styles.center}>
          {body}
        </AppText>
      ) : null}
      {action ? (
        <Button title={action.label} onPress={action.onPress} style={styles.stateAction} />
      ) : null}
    </View>
  );
}

export function ErrorState({
  title,
  body,
  onRetry,
}: {
  title: string;
  body?: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.state} accessibilityRole="alert">
      <AppText variant="heading" tone="danger" style={styles.center}>
        {title}
      </AppText>
      {body ? (
        <AppText tone="muted" style={styles.center}>
          {body}
        </AppText>
      ) : null}
      {onRetry ? (
        <Button
          title="Try again"
          variant="secondary"
          onPress={onRetry}
          style={styles.stateAction}
        />
      ) : null}
    </View>
  );
}

// -- Skeleton -----------------------------------------------------------------

export function Skeleton({
  width = '100%',
  height = 14,
}: {
  width?: number | `${number}%`;
  height?: number;
}) {
  const { colors } = useAppTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0.5);
  useEffect(() => {
    if (reduceMotion) return;
    opacity.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
    return () => cancelAnimation(opacity);
  }, [opacity, reduceMotion]);
  const pulse = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Reanimated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius.sm, backgroundColor: colors.paper }, pulse]}
    />
  );
}

// -- Code block ---------------------------------------------------------------

export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.code, { backgroundColor: colors.paper, borderColor: colors.line }]}>
      {language ? (
        <AppText variant="label" tone="faint">
          {language}
        </AppText>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <AppText variant="mono" selectable>
          {code}
        </AppText>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: hitTarget,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  section: { gap: space.xs },
  sectionTitle: { paddingHorizontal: space.lg, textTransform: 'none' },
  sectionBody: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sectionFooter: { paddingHorizontal: space.lg },
  row: {
    minHeight: hitTarget,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  rowText: { flex: 1, gap: space.xxs },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    borderRadius: radius.pill,
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: space.xxs },
  segment: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
  },
  state: { alignItems: 'center', gap: space.sm, padding: space.xl },
  stateAction: { marginTop: space.md },
  center: { textAlign: 'center' },
  code: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.md,
    gap: space.xs,
  },
});

/** An on/off switch in the desktop's colors: accent when on, a gray track when off. */
export function Toggle({
  value,
  onValueChange,
  accessibilityLabel,
  disabled,
}: {
  value: boolean;
  onValueChange: (on: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      trackColor={{ true: colors.accent, false: colors.lineStrong }}
      thumbColor="#ffffff"
      ios_backgroundColor={colors.lineStrong}
    />
  );
}
