import type { Item } from '@openworker-mobile/protocol';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText, Badge, Button } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { fonts, hitTarget, radius, space } from '@/theme/tokens';

import { visibleText } from './humanize';
import {
  answerStep,
  describeAnswer,
  joinSelected,
  QUESTION_SKIP,
  questionSpecs,
  skipAll,
  type Option,
} from './question-flow';

type QuestionItem = Extract<Item, { kind: 'question' }>;

function OptionRow({
  option,
  multi,
  selected,
  onPress,
}: {
  option: Option;
  multi: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'button'}
      accessibilityState={multi ? { checked: selected } : undefined}
      accessibilityLabel={`${visibleText(option.label)}${option.recommended ? ', recommended' : ''}${option.description ? `. ${visibleText(option.description)}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          borderColor: selected ? colors.accent : colors.lineStrong,
          backgroundColor: selected ? colors.accentSoft : colors.canvas,
        },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      {multi ? (
        <View
          style={[
            styles.check,
            {
              borderColor: selected ? colors.accent : colors.lineStrong,
              backgroundColor: selected ? colors.accent : 'transparent',
            },
          ]}>
          {selected ? <Icon name="check" size={12} color="#ffffff" /> : null}
        </View>
      ) : null}
      <View style={styles.optionText}>
        <View style={styles.optionHead}>
          <AppText style={styles.medium}>{visibleText(option.label)}</AppText>
          {option.recommended ? <Badge label="Recommended" tone="accent" /> : null}
        </View>
        {option.description ? (
          <AppText variant="meta" tone="muted">
            {visibleText(option.description)}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * A coworker's question, like the desktop's card: options (with descriptions, a
 * recommendation and a preview), multi-select, free text, grouped questions as a stepper,
 * and skipping one or all.
 */
export function QuestionCardBody({
  item,
  actionable,
  onAnswer,
}: {
  item: QuestionItem;
  actionable: boolean;
  onAnswer: (answer: string) => void;
}) {
  const { colors, type } = useAppTheme();
  const specs = questionSpecs(item);
  const grouped = specs.length > 1;
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  // One index for what is shown and what is answered.
  const idx = Math.min(step, specs.length - 1);
  const spec = specs[idx];

  if (item.resolved)
    return (
      <View style={styles.body}>
        <AppText>{visibleText(item.question)}</AppText>
        <AppText variant="meta" tone="muted">
          Answered: {visibleText(describeAnswer(item.resolved))}
        </AppText>
      </View>
    );

  const submit = (answer: string) => {
    const r = answerStep(specs, idx, answers, answer);
    setPicked([]);
    setText('');
    setPreviewIdx(null);
    if (r.done) onAnswer(r.value);
    else {
      setAnswers(r.answers);
      setStep(r.step);
    }
  };

  // Like the desktop, the pane shows the tapped option's preview, else the first one; it
  // always names the option it belongs to.
  const shownIdx =
    previewIdx !== null && spec.options[previewIdx]?.preview
      ? previewIdx
      : spec.options.findIndex((o) => o.preview);
  const preview = shownIdx >= 0 ? spec.options[shownIdx].preview : '';

  return (
    <View style={styles.body}>
      {grouped || spec.header ? (
        <View style={styles.stepper}>
          {grouped && step > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous question"
              onPress={() => setStep(step - 1)}
              hitSlop={10}>
              <Icon name="back" size={14} color={colors.muted} />
            </Pressable>
          ) : null}
          <AppText variant="label" tone={grouped ? 'accent' : 'faint'}>
            {visibleText(spec.header || `Question ${step + 1}`)}
          </AppText>
          {grouped ? (
            <AppText variant="label" tone="faint">
              · {step + 1} of {specs.length}
            </AppText>
          ) : null}
        </View>
      ) : null}
      <AppText>{visibleText(grouped ? spec.question : item.question)}</AppText>

      {!actionable ? (
        <AppText variant="meta" tone="faint">
          Waiting on a newer prompt below.
        </AppText>
      ) : (
        <>
          {spec.options.length ? (
            <View style={styles.options}>
              {spec.options.map((o, i) => (
                <OptionRow
                  key={`${i}-${o.label}`}
                  option={o}
                  multi={spec.multi}
                  selected={spec.multi ? picked.includes(o.label) : false}
                  onPress={() => {
                    setPreviewIdx(o.preview ? i : null);
                    if (spec.multi)
                      setPicked((p) =>
                        p.includes(o.label) ? p.filter((x) => x !== o.label) : [...p, o.label],
                      );
                    else submit(o.label);
                  }}
                />
              ))}
            </View>
          ) : null}
          {preview ? (
            <View style={[styles.preview, { backgroundColor: colors.paper }]}>
              <AppText variant="label" tone="faint" numberOfLines={1}>
                Preview: {visibleText(spec.options[shownIdx].label)}
              </AppText>
              <AppText
                variant="mono"
                tone="muted"
                selectable
                style={{ fontFamily: fonts.mono }}
                numberOfLines={16}>
                {visibleText(preview)}
              </AppText>
            </View>
          ) : null}
          {spec.multi && spec.options.length ? (
            <Button
              title={picked.length ? `Send (${picked.length})` : 'Send'}
              disabled={!picked.length}
              onPress={() => submit(joinSelected(picked))}
            />
          ) : null}
          {spec.allowText || spec.options.length === 0 ? (
            <View style={styles.answerRow}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={spec.options.length ? 'Or type your own answer…' : 'Your answer…'}
                placeholderTextColor={colors.placeholder}
                accessibilityLabel="Answer"
                multiline
                style={[
                  styles.answerInput,
                  type.ui,
                  { backgroundColor: colors.paper, color: colors.ink },
                ]}
              />
              <Button
                title="Send"
                onPress={() => text.trim() && submit(text.trim())}
                disabled={!text.trim()}
              />
            </View>
          ) : null}
          <View style={styles.skips}>
            <Pressable
              accessibilityRole="button"
              onPress={() => submit(QUESTION_SKIP)}
              hitSlop={8}
              style={styles.skip}>
              <AppText variant="ui" tone="muted">
                {grouped ? 'Skip question' : 'Skip'}
              </AppText>
            </Pressable>
            {grouped ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => onAnswer(skipAll(specs, idx, answers))}
                hitSlop={8}
                style={styles.skip}>
                <AppText variant="ui" tone="muted">
                  Skip all
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.sm },
  medium: { fontWeight: '500' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  options: { gap: space.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md + 2,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    minHeight: hitTarget,
  },
  optionText: { flex: 1, gap: space.xxs },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  check: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: { borderRadius: radius.md, padding: space.md, gap: space.xs },
  answerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  answerInput: {
    flex: 1,
    minHeight: hitTarget,
    maxHeight: 140,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  skips: { flexDirection: 'row', gap: space.lg },
  skip: { minHeight: hitTarget - 12, justifyContent: 'center' },
});
