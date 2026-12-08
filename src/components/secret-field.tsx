import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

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
  const theme = useTheme();
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
        <TextInput
          {...props}
          accessibilityLabel={label}
          secureTextEntry={!revealed}
          autoCorrect={false}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          importantForAutofill="no"
          textContentType="none"
          style={[styles.input, { color: theme.text }, style]}
          placeholderTextColor={theme.textSecondary}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={revealed ? `Hide ${label}` : `Show ${label}`}
          onPress={() => setRevealed((r) => !r)}
          hitSlop={8}
          style={styles.toggle}>
          <Text style={{ color: theme.textSecondary }}>{revealed ? 'Hide' : 'Show'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one },
  label: { fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
  },
  input: { flex: 1, paddingVertical: 12, fontSize: 16, fontFamily: Fonts?.mono },
  toggle: { paddingLeft: Spacing.two, paddingVertical: Spacing.two },
});
