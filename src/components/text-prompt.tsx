import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppText, Button } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

/** A small cross-platform text prompt (Alert.prompt exists only on iOS). */
export function TextPrompt({
  visible,
  title,
  initialValue,
  confirmLabel = 'Save',
  maxLength,
  onCancel,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  initialValue: string;
  confirmLabel?: string;
  maxLength?: number;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  const { colors, type } = useAppTheme();
  const [value, setValue] = useState(initialValue);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable
          style={[styles.scrim, { backgroundColor: colors.scrim }]}
          onPress={onCancel}
          accessibilityLabel="Close">
          <Pressable style={[styles.card, { backgroundColor: colors.panel }]} onPress={() => {}}>
            <AppText variant="heading">{title}</AppText>
            <TextInput
              value={value}
              onChangeText={setValue}
              autoFocus
              selectTextOnFocus
              maxLength={maxLength}
              accessibilityLabel={title}
              returnKeyType="done"
              onSubmitEditing={() => value.trim() && onSubmit(value.trim())}
              style={[
                styles.input,
                type.body,
                { backgroundColor: colors.paper, color: colors.ink },
              ]}
            />
            <View style={styles.actions}>
              <Button title="Cancel" variant="plain" onPress={onCancel} />
              <Button
                title={confirmLabel}
                onPress={() => onSubmit(value.trim())}
                disabled={!value.trim()}
              />
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { flex: 1, justifyContent: 'center', padding: space.xl },
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  input: { minHeight: hitTarget, borderRadius: radius.md, paddingHorizontal: space.md },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
