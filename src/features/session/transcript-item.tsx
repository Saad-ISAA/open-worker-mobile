import {
  connectorResponseMessage,
  directoryResponseMessage,
  itemsResponseMessage,
  planResponseMessage,
  teamResponseMessage,
  toolResponseMessage,
  type ApprovalDecision,
  type ClientFrame,
  type Item,
  type QuestionOption,
} from '@openworker-mobile/protocol';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText, Badge, Button, Chip } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

export interface CardActions {
  approve(index: number, decision: ApprovalDecision): void;
  answer(index: number, answer: string): void;
  respond(index: number, frame: ClientFrame, resolved: string): void;
  retry(): void;
}

function summarizeArgs(args: unknown): string {
  if (!args || typeof args !== 'object') return '';
  const a = args as Record<string, unknown>;
  for (const key of ['command', 'path', 'url', 'query', 'file_path', 'pattern']) {
    if (typeof a[key] === 'string') return a[key] as string;
  }
  const json = JSON.stringify(args);
  return json === '{}' ? '' : json.slice(0, 160);
}

function Card({
  title,
  children,
  tone = 'accent',
}: {
  title: string;
  children: React.ReactNode;
  tone?: 'accent' | 'warn';
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.panel,
          borderColor: tone === 'warn' ? colors.warnInk : colors.lineStrong,
        },
      ]}>
      <AppText variant="label" tone={tone === 'warn' ? 'warn' : 'accent'}>
        {title}
      </AppText>
      {children}
    </View>
  );
}

function Resolved({ text }: { text: string }) {
  return (
    <AppText variant="meta" tone="muted">
      Answered: {text}
    </AppText>
  );
}

function optionLabel(o: QuestionOption): string {
  return typeof o === 'string' ? o : o.label;
}

function QuestionCard({
  item,
  index,
  actions,
}: {
  item: Extract<Item, { kind: 'question' }>;
  index: number;
  actions: CardActions;
}) {
  const { colors, type } = useAppTheme();
  const [text, setText] = useState('');
  return (
    <Card title="Question">
      <AppText>{item.question}</AppText>
      {item.resolved ? (
        <Resolved text={item.resolved} />
      ) : (
        <>
          <View style={styles.wrap}>
            {(item.options ?? []).map((o) => (
              <Chip
                key={optionLabel(o)}
                label={optionLabel(o)}
                onPress={() => actions.answer(index, optionLabel(o))}
              />
            ))}
          </View>
          {item.allow_text !== false ? (
            <View style={styles.answerRow}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Type an answer"
                placeholderTextColor={colors.placeholder}
                accessibilityLabel="Answer"
                style={[
                  styles.answerInput,
                  type.ui,
                  { backgroundColor: colors.paper, color: colors.ink },
                ]}
              />
              <Button
                title="Send"
                onPress={() => text.trim() && actions.answer(index, text.trim())}
                disabled={!text.trim()}
              />
            </View>
          ) : null}
        </>
      )}
    </Card>
  );
}

function Decision({
  resolved,
  yes,
  no,
  onYes,
  onNo,
}: {
  resolved?: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}) {
  if (resolved) return <Resolved text={resolved} />;
  return (
    <View style={styles.actions}>
      <Button title={yes} onPress={onYes} />
      <Button title={no} variant="secondary" onPress={onNo} />
    </View>
  );
}

export function TranscriptItem({
  item,
  index,
  isLast,
  actions,
}: {
  item: Item;
  index: number;
  isLast: boolean;
  actions: CardActions;
}) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);

  switch (item.kind) {
    case 'user':
      return (
        <View style={[styles.userBubble, { backgroundColor: colors.solid }]}>
          <AppText selectable style={{ color: colors.onSolid }}>
            {item.text}
          </AppText>
          {item.attachments?.length ? (
            <AppText variant="meta" tone="muted">
              {item.attachments.length} attachment{item.attachments.length > 1 ? 's' : ''}
            </AppText>
          ) : null}
        </View>
      );
    case 'connector':
      return (
        <Card title={`From ${item.source.connector} · ${item.source.channel_name}`}>
          <AppText variant="meta" tone="muted">
            {item.source.sender_name}
          </AppText>
          <AppText selectable>{item.source.text}</AppText>
        </Card>
      );
    case 'assistant':
      return (
        <View style={styles.assistant}>
          {item.reasoning ? (
            <Pressable accessibilityRole="button" onPress={() => setOpen((o) => !o)}>
              <AppText variant="meta" tone="faint">
                {open ? '▾ Thinking' : '▸ Thinking'}
              </AppText>
              {open ? (
                <AppText variant="meta" tone="muted" selectable>
                  {item.reasoning}
                </AppText>
              ) : null}
            </Pressable>
          ) : null}
          {item.text ? <AppText selectable>{item.text}</AppText> : null}
        </View>
      );
    case 'tool': {
      const failed = item.status !== 'ok' && item.status !== '…';
      const summary = summarizeArgs(item.args);
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Step: ${item.name}, ${item.status === '…' ? 'running' : item.status}`}
          onPress={() => setOpen((o) => !o)}
          style={styles.tool}>
          <AppText
            variant="meta"
            tone={failed ? 'danger' : 'muted'}
            numberOfLines={open ? undefined : 1}>
            {item.status === '…' ? '◌' : failed ? '✕' : '✓'} {item.name}
            {summary ? ` · ${summary}` : ''}
          </AppText>
          {open && item.preview ? (
            <AppText variant="mono" tone="muted" selectable>
              {item.preview.slice(0, 4000)}
            </AppText>
          ) : null}
        </Pressable>
      );
    }
    case 'notice':
      return (
        <View style={styles.notice}>
          {item.title ? <AppText variant="ui">{item.title}</AppText> : null}
          <AppText
            variant="meta"
            tone={item.tone === 'warn' ? 'warn' : 'muted'}
            style={styles.center}>
            {item.text}
          </AppText>
          {item.retriable && isLast ? (
            <Button title="Retry" variant="plain" onPress={actions.retry} />
          ) : null}
        </View>
      );
    case 'memory':
      return (
        <View style={styles.notice}>
          <AppText variant="meta" tone="muted" style={styles.center}>
            {item.previous ? 'Memory updated: ' : 'Saved to memory: '}
            {item.text}
          </AppText>
        </View>
      );
    case 'teamcreated':
      return (
        <View style={styles.notice}>
          <AppText variant="meta" tone="muted">
            Team started: {item.workers.map((w) => w.actor).join(', ')}
          </AppText>
        </View>
      );
    case 'approval':
      return (
        <Card title="Needs your approval" tone="warn">
          <AppText>{item.name}</AppText>
          {summarizeArgs(item.args) ? (
            <AppText variant="mono" tone="muted" selectable>
              {summarizeArgs(item.args)}
            </AppText>
          ) : null}
          {item.reason ? (
            <AppText variant="ui" tone="muted">
              {item.reason}
            </AppText>
          ) : null}
          {item.mcpDestination?.host ? (
            <Badge label={`Leaves this server → ${item.mcpDestination.host}`} tone="warn" />
          ) : null}
          {item.resolved ? (
            <Resolved text={item.resolved === 'deny' ? 'Denied' : 'Allowed'} />
          ) : (
            <View style={styles.actions}>
              <Button title="Allow once" onPress={() => actions.approve(index, 'once')} />
              <Button
                title="Deny"
                variant="danger"
                onPress={() => actions.approve(index, 'deny')}
              />
              {item.readonlyOk ? (
                <Button
                  title="Allow read-only commands"
                  variant="secondary"
                  onPress={() => actions.approve(index, 'readonly_session')}
                />
              ) : null}
            </View>
          )}
        </Card>
      );
    case 'question':
      return <QuestionCard item={item} index={index} actions={actions} />;
    case 'planreq':
      return (
        <Card title="Plan to approve">
          <AppText selectable>{item.plan}</AppText>
          <Decision
            resolved={item.resolved}
            yes="Approve"
            no="Send back"
            onYes={() =>
              actions.respond(index, planResponseMessage(true, 'interactive'), 'approved')
            }
            onNo={() => actions.respond(index, planResponseMessage(false), 'rejected')}
          />
        </Card>
      );
    case 'dirreq':
      return (
        <Card title="Folder access">
          <AppText>{item.reason}</AppText>
          {item.path ? (
            <AppText variant="mono" tone="muted">
              {item.path}
            </AppText>
          ) : null}
          <Decision
            resolved={item.resolved}
            yes={item.writable ? 'Grant read and write' : 'Grant read'}
            no="Deny"
            onYes={() =>
              actions.respond(
                index,
                directoryResponseMessage(true, item.path, item.writable),
                'granted',
              )
            }
            onNo={() => actions.respond(index, directoryResponseMessage(false), 'denied')}
          />
        </Card>
      );
    case 'toolreq':
      return (
        <Card title="Tool needed">
          <AppText>
            {item.tool} {item.version ? `(${item.version})` : ''}
          </AppText>
          <AppText variant="ui" tone="muted">
            {item.reason}
          </AppText>
          <Decision
            resolved={item.resolved}
            yes={item.installable ? 'Install' : 'Continue'}
            no="Skip"
            onYes={() => actions.respond(index, toolResponseMessage(true), 'installed')}
            onNo={() => actions.respond(index, toolResponseMessage(false), 'skipped')}
          />
        </Card>
      );
    case 'connreq':
      return (
        <Card title={item.request === 'grant' ? 'Give a worker a connector' : 'Connect a service'}>
          <AppText>
            {item.connector}
            {item.worker ? ` → ${item.worker}` : ''}
          </AppText>
          <AppText variant="ui" tone="muted">
            {item.reason}
          </AppText>
          <Decision
            resolved={item.resolved}
            yes={item.request === 'grant' ? 'Grant' : 'Done, connected'}
            no="Not now"
            onYes={() => actions.respond(index, connectorResponseMessage(true), 'approved')}
            onNo={() => actions.respond(index, connectorResponseMessage(false), 'declined')}
          />
        </Card>
      );
    case 'teamreq':
      return (
        <Card title="Team to approve">
          {item.title ? <AppText>{item.title}</AppText> : null}
          {item.members.map((m, i) => (
            <AppText key={i} variant="ui" tone="muted">
              • {m.name || m.persona}
              {m.reason ? ` — ${m.reason}` : ''}
            </AppText>
          ))}
          <Decision
            resolved={item.resolved}
            yes="Approve team"
            no="Send back"
            onYes={() => actions.respond(index, teamResponseMessage(true), 'approved')}
            onNo={() => actions.respond(index, teamResponseMessage(false), 'rejected')}
          />
        </Card>
      );
    case 'itemsreq':
      return (
        <Card title="Work items to approve">
          {item.title ? <AppText>{item.title}</AppText> : null}
          {item.items.map((t, i) => (
            <AppText key={i} variant="ui" tone="muted">
              • {t.title}
            </AppText>
          ))}
          <Decision
            resolved={item.resolved}
            yes="Create items"
            no="Send back"
            onYes={() => actions.respond(index, itemsResponseMessage(true), 'approved')}
            onNo={() => actions.respond(index, itemsResponseMessage(false), 'rejected')}
          />
        </Card>
      );
  }
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.xs,
  },
  assistant: { gap: space.xs },
  tool: { paddingVertical: space.xs, gap: space.xs },
  notice: { alignItems: 'center', gap: space.xs, paddingVertical: space.xs },
  center: { textAlign: 'center' },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  answerRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  answerInput: {
    flex: 1,
    minHeight: hitTarget,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
});
