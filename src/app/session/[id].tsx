import type { Item } from '@openworker-mobile/protocol';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Markdown } from '@/components/markdown';
import { AppText, Banner, Button, Chip } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { TranscriptItem, type CardActions } from '@/features/session/transcript-item';
import { finalizeRun } from '@/features/automations/api';
import {
  launchFor,
  takePendingPrompt,
  takeRunToFinalize,
} from '@/features/session/created-sessions';
import { SkillPicker } from '@/features/session/skill-picker';
import { getSessionSkills, slashQuery, type SessionSkill } from '@/features/session/skills';
import { useSession } from '@/features/session/use-session';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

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
  | { key: 'streaming'; streaming: string; reasoning: string };

export default function SessionScreen() {
  const { colors, type } = useAppTheme();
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
    const r: Row[] = state.items.map((item, index) => ({ key: `i${index}`, item, index }));
    if (state.streaming || state.reasoning || state.running)
      r.push({ key: 'streaming', streaming: state.streaming, reasoning: state.reasoning });
    return r;
  }, [state.items, state.streaming, state.reasoning, state.running]);

  useEffect(() => {
    const t = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [rows.length, state.streaming]);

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

  const submit = () => {
    if (send(draft, pinnedSkill ?? undefined)) {
      setDraft('');
      setPinnedSkill(null);
    }
  };

  // Typing "/" at the start opens the skills picker, like the desktop's "/" menu.
  const onDraftChange = (text: string) => {
    setDraft(text);
    const q = slashQuery(text);
    if (q !== null && !pickerOpen) openPicker(q);
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.canvas }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          title: params.title || 'Session',
          headerLargeTitle: false,
          // A session opened from "New session" is the first screen of its stack, so the
          // native back button is missing: always offer a way back to the list.
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={8}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/sessions'))}>
              <AppText tone="accent">‹ Back</AppText>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Files in this session"
              hitSlop={8}
              onPress={() =>
                router.push({ pathname: '/session/files', params: { id: params.id } })
              }>
              <AppText tone="accent">Files</AppText>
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
        renderItem={({ item: row }) =>
          'item' in row ? (
            <TranscriptItem
              item={row.item}
              index={row.index}
              actionable={row.index === openCard}
              isLast={row.index === state.items.length - 1}
              actions={actions}
            />
          ) : (
            <View style={styles.streaming} accessibilityLiveRegion="polite">
              {row.reasoning && !row.streaming ? (
                <AppText variant="meta" tone="faint">
                  Thinking…
                </AppText>
              ) : null}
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
      <View
        style={[styles.composer, { borderTopColor: colors.line, backgroundColor: colors.chrome }]}>
        {state.facts.model ? (
          <AppText variant="label" tone="faint">
            {[state.facts.agent, state.facts.model, state.facts.mode].filter(Boolean).join(' · ')}
          </AppText>
        ) : null}
        {pinnedSkill ? (
          <View style={styles.chipRow}>
            <Chip label={`/${pinnedSkill}  ✕`} selected onPress={() => setPinnedSkill(null)} />
          </View>
        ) : null}
        <View style={styles.composerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Use a skill"
            hitSlop={6}
            onPress={() => openPicker()}
            style={[styles.skillButton, { backgroundColor: colors.paper }]}>
            <AppText tone="accent" variant="heading">
              /
            </AppText>
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={onDraftChange}
            placeholder={state.running ? 'Wait for the reply to finish…' : 'Message'}
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Message"
            // Commands, paths and names get mangled by autocorrect ("ls" → "Les").
            autoCorrect={false}
            multiline
            style={[styles.input, type.body, { backgroundColor: colors.paper, color: colors.ink }]}
          />
          {state.running ? (
            <Button
              title="Stop"
              variant="danger"
              onPress={() => void stop()}
              accessibilityHint="Stops the current reply"
            />
          ) : (
            <Button
              title="Send"
              onPress={submit}
              disabled={(!draft.trim() && !pinnedSkill) || !live}
            />
          )}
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
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bannerWrap: { paddingHorizontal: space.lg, paddingTop: space.sm },
  list: { padding: space.lg, gap: space.md, flexGrow: 1 },
  streaming: { gap: space.xs },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: space.xxl },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.lg,
    gap: space.xs,
  },
  chipRow: { flexDirection: 'row' },
  skillButton: {
    width: hitTarget,
    height: hitTarget,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1,
    minHeight: hitTarget,
    maxHeight: 160,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.md,
  },
});
