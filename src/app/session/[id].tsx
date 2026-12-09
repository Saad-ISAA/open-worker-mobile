import type { Attachment, Item } from '@openworker-mobile/protocol';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvoidKeyboard } from '@/components/avoid-keyboard';
import { Icon } from '@/components/icon';
import { Markdown } from '@/components/markdown';
import { AppText, Banner } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { TranscriptItem, type CardActions } from '@/features/session/transcript-item';
import {
  pickFiles,
  pickPhotos,
  takePhoto,
  type Picked,
} from '@/features/session/attachment-picker';
import { MAX_ATTACHMENTS, rejectReason } from '@/features/session/attachments';
import { attendanceBanner, getAttendance, setAttendance } from '@/features/session/attendance';
import { ModeSheet } from '@/features/session/mode-sheet';
import { ModelSheet } from '@/features/session/model-sheet';
import { isCautionMode, modeLabel } from '@/features/session/modes';
import { ThinkingBlock, TurnGroup } from '@/features/session/turn-group';
import { isNearBottom } from '@/features/session/stick-to-bottom';
import { groupTranscript, type Indexed, type TurnItem } from '@/features/session/turns';
import { finalizeRun } from '@/features/automations/api';
import {
  launchFor,
  takeDraft,
  takePendingPrompt,
  takeRunToFinalize,
} from '@/features/session/created-sessions';
import { SkillPicker } from '@/features/session/skill-picker';
import { getSessionSkills, slashQuery, type SessionSkill } from '@/features/session/skills';
import { useSession } from '@/features/session/use-session';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import { fonts, hitTarget, radius, space } from '@/theme/tokens';

/** The session mode as the desktop's composer names it. */

const CARD_KINDS = new Set<Item['kind']>([
  'approval',
  'dirreq',
  'toolreq',
  'planreq',
  'teamreq',
  'connreq',
  'itemsreq',
  'question',
]);

type Row =
  | { key: string; item: Item; index: number }
  | { key: string; turn: Indexed<TurnItem>[]; live: boolean }
  | { key: 'streaming'; streaming: string; reasoning: string };

export default function SessionScreen() {
  const { colors, type } = useAppTheme();
  const insets = useSafeAreaInsets();
  // Only the id and a display title come from the route; see created-sessions.ts.
  const params = useLocalSearchParams<{ id: string; title?: string }>();
  const active = useActiveServer();
  const launch = launchFor(params.id);
  const client = active.status === 'ready' ? active.client : null;
  const {
    state,
    status,
    lastError,
    send,
    stop,
    retry,
    setModel,
    setMode,
    answerApproval,
    answerQuestion,
    answerCard,
  } = useSession({
    client,
    sessionId: params.id,
    workspace: launch?.workspace,
    agent: launch?.agent,
  });

  // A session the app set up with a first prompt (an automation's Run now) sends it once,
  // as soon as the server has said `ready`.
  const ready = !!(state.facts.model || state.facts.agent);
  useEffect(() => {
    if (status !== 'open' || !ready || state.running) return;
    const prompt = takePendingPrompt(params.id);
    if (prompt) send(prompt);
  }, [status, ready, state.running, params.id, send]);

  // ...and when that first turn ends, the manual run is finalized on the server.
  const wasRunning = useRef(false);
  useEffect(() => {
    if (state.running) {
      wasRunning.current = true;
      return;
    }
    if (!wasRunning.current) return;
    wasRunning.current = false;
    const run = takeRunToFinalize(params.id);
    if (run && client) finalizeRun(client, run.taskId, run.runId).catch(() => {});
  }, [state.running, params.id, client]);
  const [draft, setDraft] = useState('');
  const [pinnedSkill, setPinnedSkill] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [attached, setAttached] = useState<Attachment[]>([]);
  // Who answers this session's prompts. Polled, so a change from another device shows.
  const attendanceFetcher = useMemo(
    () => (client ? () => getAttendance(client, params.id) : null),
    [client, params.id],
  );
  const { data: attendance, refresh: refreshAttendance } = usePolled(attendanceFetcher, 5000);
  const away = attendance ? attendanceBanner(attendance) : null;
  const [pickerQuery, setPickerQuery] = useState('');
  const [skills, setSkills] = useState<SessionSkill[]>([]);
  const [skillsLoading, setSkillsLoading] = useState(false);

  const openPicker = (query = '') => {
    setPickerQuery(query);
    setPickerOpen(true);
    if (!client) return;
    setSkillsLoading(true);
    getSessionSkills(client, params.id, state.facts.workspace)
      .then(setSkills)
      .catch(() => setSkills([]))
      .finally(() => setSkillsLoading(false));
  };
  const listRef = useRef<FlatList<Row>>(null);

  const rows = useMemo<Row[]>(() => {
    const r: Row[] = groupTranscript(state.items, state.running).map((b) =>
      b.type === 'turn'
        ? { key: b.key, turn: b.entries, live: b.live }
        : { key: b.key, item: b.entry.item, index: b.entry.index },
    );
    if (state.streaming || state.reasoning || state.running)
      r.push({ key: 'streaming', streaming: state.streaming, reasoning: state.reasoning });
    return r;
  }, [state.items, state.streaming, state.reasoning, state.running]);

  // Follow new content while the newest message is in view. A long session keeps growing as
  // the list renders more of it, so the end is chased on every size change, not once.
  const stick = useRef(true);
  const settled = useRef(false);
  const followEnd = () => {
    if (!stick.current) return;
    listRef.current?.scrollToEnd({ animated: settled.current });
    settled.current = true;
  };

  // The server answers a session's single pending prompt, whichever card was tapped, so
  // only the newest unanswered card can be answered; older ones are shown as stale.
  const openCard = useMemo(() => {
    for (let i = state.items.length - 1; i >= 0; i--) {
      const it = state.items[i];
      if (CARD_KINDS.has(it.kind) && !('resolved' in it && it.resolved)) return i;
    }
    return -1;
  }, [state.items]);

  const actions: CardActions = {
    approve: answerApproval,
    answer: answerQuestion,
    respond: answerCard,
    retry: () => void retry(),
  };

  const live = status === 'open';
  const banner =
    status === 'reconnecting' || status === 'connecting'
      ? { tone: 'warn' as const, title: status === 'connecting' ? 'Connecting…' : 'Reconnecting…' }
      : status === 'failed' || status === 'refused'
        ? {
            tone: 'danger' as const,
            title: "This session can't open",
            body: lastError ?? undefined,
          }
        : status === 'token_rejected'
          ? { tone: 'danger' as const, title: 'The server rejected the token' }
          : null;

  // Another screen (Files) may hand over text for the message box; it is never sent here.
  useFocusEffect(
    useCallback(() => {
      const offered = takeDraft(params.id);
      if (offered) setDraft((d) => (d.trim() ? `${d}\n\n${offered}` : offered));
    }, [params.id]),
  );

  const canSend = (!!draft.trim() || !!pinnedSkill || attached.length > 0) && live;
  const headerStatus: { label: string; tone: 'ok' | 'warn' | 'faint' } | null = state.running
    ? { label: 'Working', tone: 'ok' }
    : status === 'connecting' || status === 'reconnecting'
      ? { label: 'Connecting…', tone: 'faint' }
      : null;

  const submit = () => {
    stick.current = true;
    if (send(draft, pinnedSkill ?? undefined, attached)) {
      setDraft('');
      setPinnedSkill(null);
      setAttached([]);
    }
  };

  const addPicked = (picked: Picked[]) => {
    let next = attached;
    const problems: string[] = [];
    for (const p of picked) {
      if ('error' in p) {
        problems.push(p.error);
        continue;
      }
      const why = rejectReason(next, p.attachment);
      if (why) problems.push(why);
      else next = [...next, p.attachment];
    }
    setAttached(next);
    if (problems.length) Alert.alert('Some files weren’t attached', problems.join('\n'));
  };

  const attach = () => {
    const room = MAX_ATTACHMENTS - attached.length;
    if (room <= 0) {
      Alert.alert('Attachments', `You can attach up to ${MAX_ATTACHMENTS} files.`);
      return;
    }
    const run = (f: () => Promise<Picked[]>) => () => void f().then(addPicked);
    Alert.alert(
      'Attach',
      undefined,
      [
        { text: 'Photo library', onPress: run(() => pickPhotos(room)) },
        { text: 'Take a photo', onPress: run(takePhoto) },
        { text: 'File', onPress: run(pickFiles) },
        { text: 'Cancel', style: 'cancel' },
      ],
      // Android dialogs show three buttons at most, so Cancel is a tap outside or Back there.
      { cancelable: true },
    );
  };

  // Typing "/" at the start opens the skills picker, like the desktop's "/" menu.
  const onDraftChange = (text: string) => {
    setDraft(text);
    const q = slashQuery(text);
    if (q !== null && !pickerOpen) openPicker(q);
  };

  return (
    <AvoidKeyboard style={[styles.flex, { backgroundColor: colors.canvas }]}>
      <Stack.Screen
        options={{
          title: params.title || 'Session',
          headerLargeTitle: false,
          headerTitle: () => (
            <View style={styles.headerTitle}>
              <AppText variant="ui" numberOfLines={1} style={styles.headerTitleText}>
                {params.title || 'Session'}
              </AppText>
              {headerStatus ? (
                <AppText variant="label" tone={headerStatus.tone}>
                  {headerStatus.label}
                </AppText>
              ) : null}
            </View>
          ),
          // A session opened from "New session" is the first screen of its stack, so the
          // native back button is missing: always offer a way back to the list.
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to sessions"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/sessions'))}
              style={styles.headerButton}>
              <Icon name="back" size={20} color={colors.ink} />
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Files in this session"
              onPress={() => router.push({ pathname: '/session/files', params: { id: params.id } })}
              style={styles.headerButton}>
              <Icon name="file" size={20} color={colors.ink} />
            </Pressable>
          ),
        }}
      />
      {banner ? (
        <View style={styles.bannerWrap}>
          <Banner
            tone={banner.tone}
            title={banner.title}
            body={'body' in banner ? banner.body : undefined}
          />
        </View>
      ) : null}
      {lastError && status === 'open' ? (
        <View style={styles.bannerWrap}>
          <Banner tone="danger" title="That didn't go through" body={lastError} />
        </View>
      ) : null}
      {away ? (
        <View style={styles.bannerWrap}>
          <Banner
            tone="warn"
            title={away.title}
            body={away.body}
            action={{
              label: 'Turn off',
              onPress: () => {
                if (!client) return;
                void setAttendance(client, params.id, 'attended').then(refreshAttendance, () => {});
              },
            }}
          />
        </View>
      ) : null}
      {state.preparingSandbox ? (
        <View style={styles.bannerWrap}>
          <Banner tone="accent" title="Preparing the sandbox…" />
        </View>
      ) : null}
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={styles.list}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
        onContentSizeChange={followEnd}
        onScroll={(e) => {
          const { contentSize, contentOffset, layoutMeasurement } = e.nativeEvent;
          stick.current = isNearBottom({
            contentHeight: contentSize.height,
            offsetY: contentOffset.y,
            viewportHeight: layoutMeasurement.height,
          });
        }}
        scrollEventThrottle={100}
        renderItem={({ item: row }) =>
          'turn' in row ? (
            <TurnGroup entries={row.turn} live={row.live} />
          ) : 'item' in row ? (
            <TranscriptItem
              item={row.item}
              index={row.index}
              actionable={row.index === openCard}
              isLast={row.index === state.items.length - 1}
              actions={actions}
            />
          ) : (
            <View style={styles.streaming} accessibilityLiveRegion="polite">
              {row.reasoning && !row.streaming ? <ThinkingBlock text={row.reasoning} live /> : null}
              {row.streaming ? (
                <Markdown text={row.streaming} />
              ) : !row.reasoning ? (
                <AppText variant="meta" tone="faint">
                  {state.compacting ? 'Summarizing earlier context…' : 'Working…'}
                </AppText>
              ) : null}
            </View>
          )
        }
        ListEmptyComponent={
          live ? (
            <View style={styles.empty}>
              <AppText tone="muted">Send a message to start.</AppText>
            </View>
          ) : undefined
        }
      />
      <View style={[styles.composerWrap, { paddingBottom: insets.bottom + space.sm }]}>
        <View
          style={[
            styles.composer,
            { backgroundColor: colors.panel, borderColor: colors.line, shadowColor: colors.ink },
          ]}>
          {state.facts.model || pinnedSkill ? (
            <View style={styles.chipRow}>
              {state.facts.agent ? (
                <View
                  style={[
                    styles.chip,
                    { backgroundColor: colors.paper, borderColor: colors.line },
                  ]}>
                  <AppText variant="meta" tone="muted" numberOfLines={1}>
                    {state.facts.agent}
                  </AppText>
                </View>
              ) : null}
              {state.facts.model ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Model ${state.facts.model.replace(/^[^:]+:/, '')}. Change`}
                  disabled={state.running}
                  onPress={() => setModelOpen(true)}
                  style={({ pressed }) => [
                    styles.chip,
                    styles.modelChip,
                    { backgroundColor: colors.paper, borderColor: colors.line },
                    pressed && { backgroundColor: colors.chromePressed },
                  ]}>
                  <AppText variant="meta" tone="muted" numberOfLines={1}>
                    {state.facts.model.replace(/^[^:]+:/, '')}
                  </AppText>
                  {!state.running ? (
                    <Icon name="chevronDown" size={10} color={colors.faint} />
                  ) : null}
                </Pressable>
              ) : null}
              {pinnedSkill ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Skill ${pinnedSkill}. Remove`}
                  onPress={() => setPinnedSkill(null)}
                  hitSlop={6}
                  style={[styles.chip, styles.skillChip, { backgroundColor: colors.accentSoft }]}>
                  <AppText variant="meta" tone="accent" style={styles.medium}>
                    /{pinnedSkill}
                  </AppText>
                  <Icon name="close" size={11} color={colors.accent} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {attached.length ? (
            <View style={styles.chipRow}>
              {attached.map((a, i) => (
                <Pressable
                  key={`${i}-${a.name}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${a.name}. Remove attachment`}
                  onPress={() => setAttached((list) => list.filter((_, j) => j !== i))}
                  style={[
                    styles.chip,
                    styles.modelChip,
                    { backgroundColor: colors.paper, borderColor: colors.line },
                  ]}>
                  <Icon
                    name={a.kind === 'image' ? 'photo' : 'file'}
                    size={12}
                    color={colors.muted}
                  />
                  <AppText variant="meta" tone="muted" numberOfLines={1} style={styles.attachName}>
                    {a.name}
                  </AppText>
                  <Icon name="close" size={10} color={colors.faint} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput
            value={draft}
            onChangeText={onDraftChange}
            placeholder={state.running ? 'Wait for the reply to finish…' : 'Reply to the coworker…'}
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Message"
            // Commands, paths and names get mangled by autocorrect ("ls" → "Les").
            autoCorrect={false}
            multiline
            style={[styles.input, type.body, { color: colors.ink }]}
          />
          <View style={styles.composerBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Attach photos or files"
              onPress={attach}
              disabled={state.running}
              style={({ pressed }) => [
                styles.barButton,
                pressed && { backgroundColor: colors.chromePressed },
              ]}>
              <Icon name="add" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Use a skill"
              onPress={() => openPicker()}
              style={({ pressed }) => [
                styles.barButton,
                pressed && { backgroundColor: colors.chromePressed },
              ]}>
              <AppText tone="muted" style={styles.slash}>
                /
              </AppText>
            </Pressable>
            {state.facts.mode ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Permissions: ${modeLabel(state.facts.mode)}. Change`}
                disabled={state.running}
                onPress={() => setModeOpen(true)}
                hitSlop={8}
                style={styles.modeButton}>
                <AppText
                  variant="label"
                  tone={isCautionMode(state.facts.mode) ? 'warn' : 'faint'}
                  style={styles.mode}
                  numberOfLines={1}>
                  {modeLabel(state.facts.mode)}
                </AppText>
                {!state.running ? <Icon name="chevronDown" size={10} color={colors.faint} /> : null}
              </Pressable>
            ) : (
              <View style={styles.modeButton} />
            )}
            {state.running ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Stop"
                accessibilityHint="Stops the current reply"
                onPress={() => void stop()}
                style={[styles.sendButton, { backgroundColor: colors.ink }]}>
                <Icon name="stop" size={14} color={colors.canvas} />
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                accessibilityState={{ disabled: !canSend }}
                disabled={!canSend}
                onPress={submit}
                style={[
                  styles.sendButton,
                  { backgroundColor: canSend ? colors.accent : colors.lineStrong },
                ]}>
                <Icon name="send" size={17} color={colors.onAccent} />
              </Pressable>
            )}
          </View>
        </View>
      </View>
      <SkillPicker
        key={pickerOpen ? `open-${pickerQuery}` : 'closed'}
        visible={pickerOpen}
        skills={skills}
        loading={skillsLoading}
        initialQuery={pickerQuery}
        onClose={() => setPickerOpen(false)}
        onPick={(skill) => {
          setPinnedSkill(skill.name);
          // A "/query" typed to open the picker is replaced by the pinned skill.
          if (slashQuery(draft) !== null) setDraft('');
          setPickerOpen(false);
        }}
      />
      <ModelSheet
        visible={modelOpen}
        current={state.facts.model}
        onPick={(model) => setModel(model)}
        onClose={() => setModelOpen(false)}
      />
      <ModeSheet
        visible={modeOpen}
        sessionId={params.id}
        current={state.facts.mode}
        onPick={(mode) => setMode(mode)}
        onClose={() => {
          setModeOpen(false);
          void refreshAttendance();
        }}
      />
    </AvoidKeyboard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bannerWrap: { paddingHorizontal: space.lg, paddingTop: space.sm },
  list: { padding: space.lg, gap: space.md, flexGrow: 1 },
  streaming: { gap: space.xs },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: space.xxl },
  headerTitle: { alignItems: 'center', maxWidth: 240 },
  headerTitleText: { fontWeight: '600' },
  headerButton: {
    width: hitTarget,
    height: hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medium: { fontWeight: '500' },
  composerWrap: { paddingHorizontal: space.md, paddingTop: space.xs },
  composer: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    paddingTop: space.sm,
    paddingHorizontal: space.sm,
    paddingBottom: space.sm,
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs + 2,
    paddingHorizontal: space.xs,
  },
  attachName: { maxWidth: 150 },
  modelChip: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  chip: {
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 200,
  },
  skillChip: { borderWidth: 0 },
  input: {
    minHeight: 40,
    maxHeight: 160,
    paddingHorizontal: space.xs,
    paddingTop: space.sm,
    paddingBottom: space.xs,
  },
  composerBar: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  barButton: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slash: { fontFamily: fonts.mono, fontSize: 18 },
  modeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.xs,
    paddingRight: space.xs,
  },
  mode: { textAlign: 'right', flexShrink: 1 },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
