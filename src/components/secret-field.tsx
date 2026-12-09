import { useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { useAppTheme } from '@/theme/theme-provider';
import { fonts, hitTarget, radius, space } from '@/theme/tokens';

type Props = Omit<
  TextInputProps,
  'secureTextEntry' | 'autoCorrect' | 'autoCapitalize' | 'spellCheck' | 'textContentType'
> & {
  label: string;
};

/**
 * A masked input for an access token, with a Show/Hide toggle. Autocorrect, spell check
 * and autofill suggestions are off so the value is not learned by the keyboard.
 */
export function SecretField({ label, style, ...props }: Props) {
  const { colors, type } = useAppTheme();
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={[type.meta, { color: colors.muted }]}>{label}</Text>
      <View style={[styles.row, { backgroundColor: colors.paper }]}>
        <TextInput
          {...props}
          accessibilityLabel={label}
          secureTextEntry={!revealed}
          autoCorrect={false}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          importantForAutofill="no"
          // iOS offers to save any masked field as a password; a one-time-code field is never
          // offered, so server tokens and API keys stay out of the password manager.
          textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : 'none'}
          style={[styles.input, type.body, { color: colors.ink }, style]}
          placeholderTextColor={colors.placeholder}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={revealed ? `Hide ${label}` : `Show ${label}`}
          onPress={() => setRevealed((r) => !r)}
          hitSlop={8}
          style={styles.toggle}>
          <Text style={[type.ui, { color: colors.accent }]}>{revealed ? 'Hide' : 'Show'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    minHeight: hitTarget,
  },
  input: { flex: 1, paddingVertical: space.md, fontFamily: fonts.mono },
  toggle: { paddingLeft: space.sm, paddingVertical: space.sm },
});
