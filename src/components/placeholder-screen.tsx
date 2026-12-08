import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

type Props = { title: string; body: string };

/** Temporary empty state used by screens that are not built yet. */
export function PlaceholderScreen({ title, body }: Props) {
  const colors = useTheme();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>{body}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  card: { alignItems: 'center', gap: 8 },
  title: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, textAlign: 'center', lineHeight: 21 },
});
