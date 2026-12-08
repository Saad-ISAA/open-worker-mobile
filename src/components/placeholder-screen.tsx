import { ScrollView, StyleSheet } from 'react-native';

import { EmptyState } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';

type Props = { title: string; body: string };

/** Temporary empty state used by screens that are not built yet. */
export function PlaceholderScreen({ title, body }: Props) {
  const { colors } = useAppTheme();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={styles.container}>
      <EmptyState title={title} body={body} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center' },
});
