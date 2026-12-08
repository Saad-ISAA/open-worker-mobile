import { planResponseMessage, type ClientFrame, type Item } from '@openworker-mobile/protocol';
import { useState } from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';

import { Markdown } from '@/components/markdown';
import { AppText, Button } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { fonts, hitTarget, radius, space } from '@/theme/tokens';

import { visibleText } from './humanize';

type PlanItem = Extract<Item, { kind: 'planreq' }>;

const KIND_LABEL = new Map([
  ['write', 'Write'],
  ['delete', 'Delete'],
  ['run', 'Run'],
  ['send', 'Send'],
]);

function kindLabel(kind: unknown): string {
  return KIND_LABEL.get(String(kind)) ?? visibleText(String(kind));
}

/**
 * A proposed plan, as on the desktop. In the usual case: approve and keep asking per step,
 * approve and run (the session switches to bypass approvals, so it confirms first), or
 * request changes with feedback. A plan proposed under auto-approve lists its exact steps,
 * risky ones marked, and only approves or sends back: its mode does not change.
 */
export function PlanCardBody({
  item,
  actionable,
  onRespond,
}: {
  item: PlanItem;
  actionable: boolean;
  onRespond: (frame: ClientFrame, resolved: 'approved' | 'rejected') => void;
}) {
  const { colors, type } = useAppTheme();
  const [rejecting, setRejecting] = useState(false);
  const [feedback, setFeedback] = useState('');
  // The flag, not the step list, decides the buttons: a plan proposed under auto-approve
  // never offers a mode change, even if its steps are missing.
  const restricted = !!item.autoApprove;
  // Steps are always shown when present; the scoped-grant note is true only under
  // auto-approve, so only that case shows it.
  const steps = item.steps;

  const approveAndRun = () =>
    Alert.alert(
      'Approve and run?',
      'The session switches to Bypass approvals: the coworker runs the plan’s edits and commands without asking. Basic safety checks stay on.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve & run',
          onPress: () => onRespond(planResponseMessage(true, 'auto'), 'approved'),
        },
      ],
    );

  return (
    <View style={styles.body}>
      <Markdown text={visibleText(item.plan)} />
      {steps?.length ? (
        <View style={styles.steps}>
          {steps.map((s, i) => (
            <View
              key={i}
              style={[
                styles.step,
                s.risky
                  ? { backgroundColor: colors.warnSoft, borderColor: colors.lineStrong }
                  : { borderColor: colors.line },
              ]}>
              <AppText variant="label" tone={s.risky ? 'warn' : 'muted'} style={styles.kind}>
                {kindLabel(s.kind)}
                {s.risky ? ' · risky' : ''}
              </AppText>
              <AppText variant="meta" style={{ fontFamily: fonts.mono }} selectable>
                {visibleText(s.target)}
                {s.destination ? ` → ${visibleText(s.destination)}` : ''}
              </AppText>
              {s.note ? (
                <AppText variant="meta" tone="muted">
                  {visibleText(s.note)}
                </AppText>
              ) : null}
            </View>
          ))}
          {restricted ? (
            <AppText variant="meta" tone="muted">
              Approving lets these exact steps run without a card, for this request only. Anything
              else is still reviewed, and safety checks still ask you.
            </AppText>
          ) : (
            <AppText variant="meta" tone="warn">
              Approve &amp; run switches the whole session to Bypass approvals: the coworker is not
              limited to the steps listed above.
            </AppText>
          )}
        </View>
      ) : null}

      {item.resolved ? (
        <AppText variant="meta" tone="muted">
          {item.resolved === 'approved' ? 'Plan approved' : 'Sent back for changes'}
        </AppText>
      ) : !actionable ? (
        <AppText variant="meta" tone="faint">
          Waiting on a newer prompt below.
        </AppText>
      ) : rejecting ? (
        <View style={styles.actions}>
          <TextInput
            value={feedback}
            onChangeText={setFeedback}
            placeholder="What should change about the plan?"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Feedback on the plan"
            multiline
            autoFocus
            style={[styles.input, type.ui, { backgroundColor: colors.paper, color: colors.ink }]}
          />
          <View style={styles.row}>
            <Button
              title="Back"
              variant="secondary"
              onPress={() => setRejecting(false)}
              style={styles.grow}
            />
            <Button
              title="Send feedback"
              disabled={!feedback.trim()}
              onPress={() =>
                onRespond(planResponseMessage(false, undefined, feedback.trim()), 'rejected')
              }
              style={styles.grow}
            />
          </View>
        </View>
      ) : restricted ? (
        <View style={styles.row}>
          <Button
            title="Request changes"
            variant="secondary"
            onPress={() => setRejecting(true)}
            style={styles.grow}
          />
          <Button
            title="Approve"
            onPress={() => onRespond(planResponseMessage(true), 'approved')}
            style={styles.grow}
          />
        </View>
      ) : (
        <View style={styles.actions}>
          <Button title="Approve & run" onPress={approveAndRun} />
          <View style={styles.row}>
            <Button
              title="Approve — ask per step"
              variant="secondary"
              onPress={() => onRespond(planResponseMessage(true, 'interactive'), 'approved')}
              style={styles.grow}
            />
            <Button
              title="Request changes"
              variant="secondary"
              onPress={() => setRejecting(true)}
              style={styles.grow}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  steps: { gap: space.xs + 2 },
  step: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.sm + 2,
    paddingVertical: space.xs + 2,
    gap: space.xxs,
  },
  kind: { textTransform: 'none' },
  actions: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
  input: {
    minHeight: hitTarget + 20,
    maxHeight: 160,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    textAlignVertical: 'top',
  },
});
