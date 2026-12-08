import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText, Badge, Button, EmptyState } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

import { filterSkills, type SessionSkill } from './skills';

/** A bottom sheet listing the session's enabled skills; picking one pins it to the next message. */
export function SkillPicker({
  visible,
  skills,
  loading,
  initialQuery = '',
  onPick,
  onClose,
}: {
  visible: boolean;
  skills: SessionSkill[];
  loading: boolean;
  initialQuery?: string;
  onPick: (skill: SessionSkill) => void;
  onClose: () => void;
}) {
  const { colors, type } = useAppTheme();
  const [query, setQuery] = useState(initialQuery);
  const rows = useMemo(() => filterSkills(skills, query), [skills, query]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable
        style={[styles.scrim, { backgroundColor: colors.scrim }]}
        onPress={onClose}
        accessibilityLabel="Close">
        <Pressable style={[styles.sheet, { backgroundColor: colors.panel }]} onPress={() => {}}>
          <View style={styles.head}>
            <AppText variant="heading">Use a skill</AppText>
            <Button title="Close" variant="plain" onPress={onClose} />
          </View>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search skills"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Search skills"
            autoCorrect={false}
            autoCapitalize="none"
            style={[styles.search, type.body, { backgroundColor: colors.paper, color: colors.ink }]}
          />
          <FlatList
            data={rows}
            keyExtractor={(s) => s.name}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Use skill ${item.name}`}
                onPress={() => onPick(item)}
                style={({ pressed }) => [
                  styles.row,
                  { borderBottomColor: colors.line },
                  pressed && { backgroundColor: colors.chromePressed },
                ]}>
                <View style={styles.rowText}>
                  <AppText variant="mono">/{item.name}</AppText>
                  {item.description ? (
                    <AppText variant="meta" tone="muted" numberOfLines={2}>
                      {item.description}
                    </AppText>
                  ) : null}
                </View>
                {item.scope && item.scope !== 'global' ? <Badge label={item.scope} /> : null}
              </Pressable>
            )}
            ListEmptyComponent={
              <EmptyState
                title={loading ? 'Loading skills…' : 'No skills'}
                body={loading ? undefined : 'Skills installed on the server show up here.'}
              />
            }
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '75%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  search: { minHeight: hitTarget, borderRadius: radius.md, paddingHorizontal: space.md },
  row: {
    minHeight: hitTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, gap: space.xxs },
});
