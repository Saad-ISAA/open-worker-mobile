import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

/**
 * Keeps a screen's bottom (a composer, a Save button) above the keyboard on both platforms.
 * The keyboard is measured from the top of the window, but a screen under a header starts
 * lower, so the offset is where this view actually begins on screen. A fixed number only
 * fits one platform's header.
 */
export function AvoidKeyboard({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [top, setTop] = useState(0);
  return (
    <View
      ref={ref}
      style={styles.flex}
      onLayout={() => ref.current?.measureInWindow((_x, y) => setTop(Math.max(0, y)))}>
      <KeyboardAvoidingView
        style={[styles.flex, style]}
        behavior="padding"
        keyboardVerticalOffset={top}>
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
