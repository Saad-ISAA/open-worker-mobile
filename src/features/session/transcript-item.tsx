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

import { Markdown } from '@/components/markdown';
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
        // A prompt that grants something keeps a warning frame, so it never looks like an
        // informational card.
        tone === 'warn'
          ? { backgroundColor: colors.panel, borderColor: colors.warnInk, borderWidth: 1 }
          : { backgroundColor: colors.panel, borderColor: colors.lineStrong },
      ]}>
      <View style={styles.cardHead}>
        <Badge label={title} tone={tone} />
      </View>
      {children}
    </View>
  );
}

/** An older prompt: the server only accepts an answer for the newest one. */
function Stale() {
  return (
    <AppText variant="meta" tone="faint">
      Waiting on a newer prompt below.
    </AppText>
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
  actionable,
}: {
  item: Extract<Item, { kind: 'question' }>;
  index: number;
  actions: CardActions;
  actionable: boolean;
}) {
  const { colors, type } = useAppTheme();
  const [text, setText] = useState('');
  return (
    <Card title="Question">
      <AppText>{item.question}</AppText>
      {item.resolved ? (
        <Resolved text={item.resolved} />
      ) : !actionable ? (
        <Stale />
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
  stale,
  yes,
  no,
  onYes,
  onNo,
}: {
  resolved?: string;
  stale: boolean;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}) {
  if (resolved) return <Resolved text={resolved} />;
  if (stale) return <Stale />;
  return (
    <View style={styles.actions}>
      <Button title={yes} onPress={onYes} />
      <Button title={no} variant="secondary" onPress={onNo} />
    </View>
  );
}

/**
 * The full arguments of an approval, pretty-printed with every key. An approval is a
 * security decision, so nothing is summarized away: long payloads collapse behind an
 * explicit "Show all", with a visible truncation marker.
 */
function ArgsBlock({ args }: { args: unknown }) {
  const { colors } = useAppTheme();
  const [all, setAll] = useState(false);
  if (args === undefined || args === null) return null;
  let text: string;
  try {
    text = typeof args === 'string' ? args : JSON.stringify(args, null, 2);
  } catch {
    text = String(args);
  }
  // Make control characters visible rather than letting them hide text.
  text = text.replace(
    // Control characters, plus bidi overrides and invisible format characters that could make
    // the text read differently from what it is.
    /[\u0000-\u0008\u000b-\u001f\u007f\u00ad\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  // Collapse long payloads by characters and by lines, so blank lines cannot push the rest
  // of the payload out of view.
  const LIMIT = 1200;
  const MAX_LINES = 30;
  const lines = text.split('\n');
  const cut =
    lines.length > MAX_LINES ? Math.min(lines.slice(0, MAX_LINES).join('\n').length, LIMIT) : LIMIT;
  const long = text.length > cut;
  return (
    <View style={[styles.args, { backgroundColor: colors.paper }]}>
      <AppText variant="mono" tone="ink" selectable>
        {long && !all ? `${text.slice(0, cut)}\n… (${text.length - cut} more characters)` : text}
      </AppText>
      {long ? (
        <Button
          title={all ? 'Show less' : 'Show all'}
          variant="plain"
          onPress={() => setAll((v) => !v)}
        />
      ) : null}
    </View>
  );
}

/** The facts the server attaches to explain the risk of an approval. */
function RiskFacts({ item }: { item: Extract<Item, { kind: 'approval' }> }) {
  const facts: { label: string; tone: 'warn' | 'neutral' | 'teal' }[] = [];
  if (item.category) facts.push({ label: item.category, tone: 'neutral' });
  if (item.provenance) facts.push({ label: item.provenance, tone: 'warn' });
  if (item.escalation?.reason) facts.push({ label: item.escalation.reason, tone: 'warn' });
  else if (item.reviewerUnsure)
    facts.push({ label: `Reviewer unsure: ${item.reviewerUnsure}`, tone: 'warn' });
  if (item.mcpDestination)
    facts.push({
      label: item.mcpDestination.host
        ? `Leaves this server → ${item.mcpDestination.host}`
        : `Runs a program on the server (${item.mcpDestination.transport})`,
      tone: 'warn',
    });
  if (item.siteWall) facts.push({ label: `Blocked site: ${item.siteWall}`, tone: 'warn' });
  if (item.networkRequest)
    for (const h of item.networkRequest.hosts)
      facts.push({ label: `Network: ${h.host}`, tone: 'warn' });
  if (item.searchProvider) facts.push({ label: `Search via ${item.searchProvider}`, tone: 'teal' });
  if (item.fetchProvider) facts.push({ label: `Fetched via ${item.fetchProvider}`, tone: 'teal' });
  if (item.standingTarget) facts.push({ label: `Target: ${item.standingTarget}`, tone: 'neutral' });
  if (item.workerCall)
    facts.push({
      label: `Worker ${item.workerCall.worker ?? ''} wants ${item.workerCall.tool}`.trim(),
      tone: 'warn',
    });
  if (!facts.length) return null;
  return (
    <View style={styles.wrap}>
      {facts.map((f, i) => (
        <Badge key={i} label={f.label} tone={f.tone} />
      ))}
    </View>
  );
}

export function TranscriptItem({
  item,
  index,
  isLast,
  actionable,
  actions,
}: {
  item: Item;
  index: number;
  isLast: boolean;
  /** Only the newest unanswered prompt can be answered (the server answers whichever is pending). */
  actionable: boolean;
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
          {item.text ? <Markdown text={item.text} /> : null}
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
        <Card title="Needs approval" tone="warn">
          <AppText style={styles.cardTitle}>{item.name}</AppText>
          {item.reason ? (
            <AppText variant="ui" tone="muted">
              {item.reason}
            </AppText>
          ) : null}
          <RiskFacts item={item} />
          <ArgsBlock args={item.args} />
          {item.resolved ? (
            <Resolved text={item.resolved === 'deny' ? 'Denied' : 'Allowed'} />
          ) : !actionable ? (
            <Stale />
          ) : (
            <View style={styles.actions}>
              <Button
                title="Allow once"
                onPress={() => actions.approve(index, 'once')}
                style={styles.grow}
              />
              <Button
                title="Deny"
                variant="secondary"
                onPress={() => actions.approve(index, 'deny')}
                style={styles.grow}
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
      return <QuestionCard item={item} index={index} actions={actions} actionable={actionable} />;
    case 'planreq':
      return (
        <Card title="Plan to approve">
          <AppText selectable>{item.plan}</AppText>
          <Decision
            stale={!actionable}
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
            stale={!actionable}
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
            stale={!actionable}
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
            stale={!actionable}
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
            stale={!actionable}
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
            stale={!actionable}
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
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md + 2,
    gap: space.sm + 2,
  },
  cardHead: { flexDirection: 'row' },
  cardTitle: { fontWeight: '600' },
  grow: { flexGrow: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  answerRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  args: { gap: space.xs, borderRadius: radius.md, padding: space.md },
  answerInput: {
    flex: 1,
    minHeight: hitTarget,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
});
