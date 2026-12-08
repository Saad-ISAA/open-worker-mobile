import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AppText, Banner, Button, SegmentedControl } from '@/components/ui';
import { getAutomation } from '@/features/automations/api';
import { fromCron, phoneTimeZone, toCron, type Repeat } from '@/features/automations/schedule';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

/**
 * Create or edit an automation with what the server's REST API can set: title,
 * instructions, a time and a repeat, and (on create) the time zone. Workspace, coworker,
 * notifications and run limits are not settable over REST; asking a coworker in a chat
 * ("every Monday, remind me to…") is the route for those.
 */
export default function AutomationFormScreen() {
  const { colors, type } = useAppTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;

  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [time, setTime] = useState('09:00');
  const [repeat, setRepeat] = useState<Repeat>('daily');
  const [zone, setZone] = useState<'server' | 'phone'>('server');
  const [customCron, setCustomCron] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editing: prefill from the server.
  useEffect(() => {
    if (!id || !client) return;
    let alive = true;
    getAutomation(client, id)
      .then(({ task }) => {
        if (!alive) return;
        setTitle(task.title);
        setInstructions(task.instructions);
        const parsed = fromCron(task.schedule_raw?.cron);
        setTime(parsed.time);
        setRepeat(parsed.repeat);
        setCustomCron(parsed.custom);
      })
      .catch((e) => alive && setError(describeError(e)));
    return () => {
      alive = false;
    };
  }, [id, client]);

  const cron = toCron(time, repeat);
  const canSave = !!title.trim() && !!instructions.trim() && !!cron && !busy;

  const save = async () => {
    if (!client || !cron) return;
    setBusy(true);
    setError(null);
    try {
      if (id) {
        await client.patch(`/v1/automations/${encodeURIComponent(id)}`, {
          title: title.trim(),
          instructions: instructions.trim(),
          cron,
        });
        router.back();
      } else {
        const r = await client.post<{ ok: boolean; task: { id: string } }>('/v1/automations', {
          title: title.trim(),
          instructions: instructions.trim(),
          cron,
          timezone: zone === 'phone' ? phoneTimeZone() : 'local',
        });
        router.replace({ pathname: '/automation/[id]', params: { id: r.task.id } });
      }
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const input = [
    styles.input,
    type.body,
    { backgroundColor: colors.canvas, borderColor: colors.lineStrong, color: colors.ink },
  ];

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: id ? 'Edit automation' : 'New automation',
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.back()}
              hitSlop={12}
              style={styles.cancel}>
              <AppText tone="accent">Cancel</AppText>
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: colors.canvas }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.page}>
        {error ? <Banner tone="danger" title="Couldn't save" body={error} /> : null}
        {!id ? (
          <AppText variant="meta" tone="muted">
            The server runs this on a schedule, even when no app is open. To pick a coworker or
            folder, ask in a chat instead, for example “every Monday, summarise my inbox”.
          </AppText>
        ) : null}
        <View style={styles.field}>
          <AppText variant="label" tone="faint">
            Title
          </AppText>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Morning brief"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Title"
            style={input}
          />
        </View>
        <View style={styles.field}>
          <AppText variant="label" tone="faint">
            Instructions
          </AppText>
          <TextInput
            value={instructions}
            onChangeText={setInstructions}
            placeholder="What should the coworker do each time?"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Instructions"
            multiline
            style={[...input, styles.multiline]}
          />
        </View>
        <View style={styles.field}>
          <AppText variant="label" tone="faint">
            At (24-hour time)
          </AppText>
          <TextInput
            value={time}
            onChangeText={setTime}
            placeholder="09:00"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Time"
            keyboardType="numbers-and-punctuation"
            style={input}
          />
          {!cron ? (
            <AppText variant="meta" tone="danger">
              Use HH:MM, for example 08:30.
            </AppText>
          ) : null}
        </View>
        <View style={styles.field}>
          <AppText variant="label" tone="faint">
            Repeat
          </AppText>
          <SegmentedControl<Repeat>
            accessibilityLabel="Repeat"
            value={repeat}
            onChange={setRepeat}
            options={[
              { value: 'daily', label: 'Every day' },
              { value: 'weekdays', label: 'Weekdays' },
              { value: 'weekends', label: 'Weekends' },
            ]}
          />
        </View>
        {customCron ? (
          <Banner
            tone="warn"
            title="This automation has a custom schedule"
            body="Saving here replaces it with the time and repeat above."
          />
        ) : null}
        {!id ? (
          <View style={styles.field}>
            <AppText variant="label" tone="faint">
              Time zone
            </AppText>
            <SegmentedControl<'server' | 'phone'>
              accessibilityLabel="Time zone"
              value={zone}
              onChange={setZone}
              options={[
                { value: 'server', label: "Server's time" },
                { value: 'phone', label: `This phone (${phoneTimeZone()})` },
              ]}
            />
          </View>
        ) : null}
        <Button
          title={id ? 'Save' : 'Create automation'}
          onPress={save}
          disabled={!canSave}
          loading={busy}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: space.lg, paddingBottom: space.xxl, gap: space.lg },
  field: { gap: space.xs + 2 },
  cancel: { paddingHorizontal: space.sm, minHeight: hitTarget, justifyContent: 'center' },
  input: {
    minHeight: hitTarget,
    borderRadius: radius.md + 2,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
});
