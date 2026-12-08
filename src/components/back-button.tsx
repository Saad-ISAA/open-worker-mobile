import { router, useCanGoBack, type Href } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget } from '@/theme/tokens';

/**
 * A header back button for screens that open as the first page of their own stack, where
 * the platform draws none. Falls back to `fallback` when there is nothing to go back to
 * (for example after a deep link).
 */
export function BackButton({ label = 'Back', fallback }: { label?: string; fallback: Href }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
      style={styles.button}>
      <Icon name="back" size={20} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: hitTarget, height: hitTarget, alignItems: 'center', justifyContent: 'center' },
});

/** A back button only when there is a screen to go back to (not on a starting screen). */
export function BackButtonIfAny({ fallback }: { fallback: Href }) {
  const canGoBack = useCanGoBack();
  return canGoBack ? <BackButton fallback={fallback} /> : null;
}
