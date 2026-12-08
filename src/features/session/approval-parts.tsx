import type { Item } from '@openworker-mobile/protocol';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Button } from '@/components/ui';
import { useAppTheme } from '@/theme/theme-provider';
import { radius, space } from '@/theme/tokens';

import { visibleText } from './humanize';

/**
 * The full arguments of an approval, pretty-printed with every key. An approval is a
 * security decision, so nothing is summarized away: long payloads collapse behind an
 * explicit "Show all", with a visible truncation marker.
 */
export function ArgsBlock({ args }: { args: unknown }) {
  const { colors } = useAppTheme();
  const [all, setAll] = useState(false);
  if (args === undefined || args === null) return null;
  let text: string;
  try {
    text = typeof args === 'string' ? args : JSON.stringify(args, null, 2);
  } catch {
    text = String(args);
  }
  text = visibleText(text);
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
export function RiskFacts({ item }: { item: Extract<Item, { kind: 'approval' }> }) {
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
        <Badge key={i} label={visibleText(f.label)} tone={f.tone} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  args: { gap: space.xs, borderRadius: radius.md, padding: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
