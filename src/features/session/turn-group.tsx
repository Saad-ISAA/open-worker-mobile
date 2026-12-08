import type { Item } from '@openworker-mobile/protocol';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Markdown } from '@/components/markdown';
import { AppText, Badge } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { fonts, radius, space } from '@/theme/tokens';

import { humanizeAsk, humanizeStep, lineText, shortArgs, type HumanLine } from './humanize';
import { stepCount, stepRows, type Indexed, type TurnItem } from './turns';

type ToolItem = Extract<Item, { kind: 'tool' }>;
type ApprovalItem = Extract<Item, { kind: 'approval' }>;

/** A step sentence: the verb muted, the object (file, command) in ink. */
function LineText({ line, open }: { line: HumanLine; open: boolean }) {
  return (
    <AppText variant="ui" tone="muted" numberOfLines={open ? undefined : 2} style={styles.lineText}>
      {line.pre}
      {line.obj ? <AppText variant="ui">{line.obj}</AppText> : null}
      {line.post ?? ''}
    </AppText>
  );
}

function ApprovalBadge({ resolved }: { resolved?: string }) {
  return resolved === 'deny' ? (
    <Badge label="Declined" tone="danger" />
  ) : (
    <Badge label="Approved" tone="ok" />
  );
}

function Dot({ tone }: { tone: 'ok' | 'danger' | 'running' }) {
  const { colors } = useAppTheme();
  if (tone === 'running')
    return (
      <View style={styles.dotBox}>
        <ActivityIndicator size="small" color={colors.accent} style={styles.spinner} />
      </View>
    );
  return (
    <View style={styles.dotBox}>
      <View
        style={[styles.dot, { backgroundColor: tone === 'ok' ? colors.okDot : colors.danger }]}
      />
    </View>
  );
}

/** One step. Tapping it shows the raw call and its result, as the desktop's "raw" does. */
export function StepLine({ tool, approval }: { tool: ToolItem; approval?: ApprovalItem }) {
  const { colors } = useAppTheme();
  const [raw, setRaw] = useState(false);
  const running = tool.status === '…';
  const failed = !running && tool.status !== 'ok';
  const line = humanizeStep(tool.name, tool.args, tool.preview);
  const preview = tool.preview
    ? tool.preview.length > 1500
      ? `${tool.preview.slice(0, 1500)}\n…`
      : tool.preview
    : '';
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${lineText(line)}, ${running ? 'running' : failed ? tool.status : 'done'}`}
        accessibilityHint={raw ? 'Hides the details' : 'Shows the raw call and result'}
        disabled={running}
        onPress={() => setRaw((r) => !r)}
        style={({ pressed }) => [styles.step, pressed && { backgroundColor: colors.paper }]}>
        <Dot tone={running ? 'running' : failed ? 'danger' : 'ok'} />
        <View style={styles.stepBody}>
          <LineText line={line} open={raw} />
          {approval || tool.standingRule || failed || tool.hidden ? (
            <View style={styles.badges}>
              {approval ? <ApprovalBadge resolved={approval.resolved} /> : null}
              {!approval && tool.approvalOrigin === 'user' ? <ApprovalBadge /> : null}
              {tool.standingRule ? <Badge label="Auto-allowed" tone="teal" /> : null}
              {tool.hidden ? <Badge label={`${tool.hidden} hidden`} tone="warn" /> : null}
              {failed ? <Badge label={tool.status} tone="danger" /> : null}
            </View>
          ) : null}
        </View>
      </Pressable>
      {raw ? (
        <View style={[styles.raw, { backgroundColor: colors.paper, borderColor: colors.line }]}>
          <AppText variant="mono" tone="muted" selectable style={styles.rawText}>
            {`${tool.name}  ${shortArgs(tool.args)}`}
            {preview ? `\n→ ${preview}` : ''}
          </AppText>
        </View>
      ) : null}
      {tool.status === 'denied' && tool.reviewerReason ? (
        <View style={[styles.raw, { backgroundColor: colors.dangerSoft, borderColor: colors.line }]}>
          <AppText variant="label" tone="danger">
            Blocked by the reviewer
          </AppText>
          <AppText variant="meta">{tool.reviewerReason}</AppText>
        </View>
      ) : null}
    </View>
  );
}

/**
 * A turn's activity as one disclosure: "4 steps", closed by default like the desktop.
 * Open, it lists the coworker's narration and each step as a plain sentence.
 */
export function TurnGroup({ entries, live }: { entries: Indexed<TurnItem>[]; live: boolean }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const items = entries.map((e) => e.item);
  const rows = stepRows(items);
  const n = stepCount(rows);
  const running = live || items.some((it) => it.kind === 'tool' && it.status === '…');
  const declined = items.filter((it) => it.kind === 'approval' && it.resolved === 'deny').length;
  const failed = items.filter(
    (it) => it.kind === 'tool' && it.status !== 'ok' && it.status !== '…',
  ).length;
  const label = `${n} ${n === 1 ? 'step' : 'steps'}`;
  const lastNarration = [...items]
    .reverse()
    .find((it): it is Extract<TurnItem, { kind: 'assistant' }> => it.kind === 'assistant' && !!it.text);

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${running ? `Running ${label}` : label}${failed ? `, ${failed} failed` : ''}${declined ? `, ${declined} declined` : ''}`}
        onPress={() => setOpen((o) => !o)}
        style={styles.head}>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={11} color={colors.faint} />
        {running ? <ActivityIndicator size="small" color={colors.accent} style={styles.spinner} /> : null}
        <AppText variant="ui" tone="faint" numberOfLines={1} style={styles.headText}>
          <AppText variant="ui" tone={running ? 'accent' : 'faint'}>
            {running ? `Running ${label}…` : label}
          </AppText>
          {failed ? <AppText variant="ui" tone="danger">{` · ${failed} failed`}</AppText> : null}
          {declined ? (
            <AppText variant="ui" tone="danger">{` · ${declined} declined`}</AppText>
          ) : null}
          {running && !open && lastNarration ? ` · ${lastNarration.text.replace(/\s+/g, ' ')}` : ''}
        </AppText>
      </Pressable>
      {open ? (
        <View style={[styles.body, { borderLeftColor: colors.line }]}>
          {rows.map((row, i) =>
            row.type === 'narration' ? (
              <View key={i} style={styles.narration}>
                <Markdown text={row.text} muted />
              </View>
            ) : row.type === 'ask' ? (
              <View key={i} style={styles.step}>
                <Dot tone={row.approval.resolved === 'deny' ? 'danger' : 'ok'} />
                <View style={styles.stepBody}>
                  <LineText line={humanizeAsk(row.approval.name, row.approval.args)} open={false} />
                  <View style={styles.badges}>
                    <ApprovalBadge resolved={row.approval.resolved} />
                  </View>
                </View>
              </View>
            ) : (
              <StepLine key={i} tool={row.tool} approval={row.approval} />
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}

/** The model's reasoning: a quiet "Thought process" disclosure, closed by default. */
export function ThinkingBlock({ text, live }: { text: string; live?: boolean }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        hitSlop={8}
        style={styles.thinkingHead}>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={11} color={colors.faint} />
        <AppText variant="meta" tone="faint">
          {live ? 'Thinking…' : 'Thought process'}
        </AppText>
      </Pressable>
      {open ? (
        <View style={[styles.thinkingBody, { borderLeftColor: colors.line }]}>
          <AppText variant="meta" tone="muted" selectable>
            {text}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xs + 2,
  },
  headText: { flex: 1 },
  spinner: { transform: [{ scale: 0.7 }] },
  body: {
    marginLeft: space.xs,
    marginTop: space.xs,
    paddingLeft: space.sm,
    borderLeftWidth: 2,
    gap: space.xxs,
  },
  narration: { paddingHorizontal: space.sm, paddingVertical: space.xs },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs + 1,
    borderRadius: radius.md,
  },
  stepBody: { flex: 1, gap: space.xs },
  lineText: { lineHeight: 20 },
  dotBox: { width: 14, height: 20, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  raw: {
    marginLeft: space.xl,
    marginRight: space.xs,
    marginVertical: space.xs,
    padding: space.sm + 2,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.xxs,
  },
  rawText: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 18 },
  thinkingHead: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 1, paddingVertical: 2 },
  thinkingBody: {
    marginLeft: space.xs,
    marginTop: space.xs,
    marginBottom: space.xs,
    paddingLeft: space.sm + 2,
    paddingVertical: space.xs,
    borderLeftWidth: 2,
  },
});
