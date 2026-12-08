// Development-only gallery of the base components, in the current theme and text size.
// Open <metro url>/--/dev-gallery. Nothing here ships in a release build.

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { SecretField } from '@/components/secret-field';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Chip,
  CodeBlock,
  EmptyState,
  ErrorState,
  ListRow,
  Section,
  SegmentedControl,
  Skeleton,
} from '@/components/ui';
import { useAppTheme, type ThemePref } from '@/theme/theme-provider';
import { space, type TextSize } from '@/theme/tokens';

export default function DevGallery() {
  const { colors, pref, setPref, textSize, setTextSize } = useAppTheme();
  const [chip, setChip] = useState('All');
  if (!__DEV__) return null;
  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={styles.page}
      contentInsetAdjustmentBehavior="automatic">
      <AppText variant="title">Components</AppText>

      <SegmentedControl<ThemePref>
        accessibilityLabel="Appearance"
        value={pref}
        onChange={setPref}
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
          { value: 'auto', label: 'Auto' },
        ]}
      />
      <SegmentedControl<TextSize>
        accessibilityLabel="Text size"
        value={textSize}
        onChange={setTextSize}
        options={[
          { value: 'small', label: 'Small' },
          { value: 'default', label: 'Default' },
          { value: 'large', label: 'Large' },
        ]}
      />

      <View style={styles.group}>
        <AppText variant="heading">Type scale</AppText>
        <AppText variant="title">Title</AppText>
        <AppText variant="heading">Heading</AppText>
        <AppText>Body text for transcripts and reading.</AppText>
        <AppText variant="ui">UI text for rows and controls.</AppText>
        <AppText variant="meta" tone="muted">
          Meta text for captions and descriptions.
        </AppText>
        <AppText variant="label" tone="faint">
          Label
        </AppText>
        <AppText variant="mono">mono: ls -la ~/OpenWorker</AppText>
      </View>

      <View style={styles.row}>
        <Button title="Primary" onPress={() => {}} />
        <Button title="Secondary" variant="secondary" onPress={() => {}} />
      </View>
      <View style={styles.row}>
        <Button title="Plain" variant="plain" onPress={() => {}} />
        <Button title="Delete" variant="danger" onPress={() => {}} />
        <Button title="Saving" loading onPress={() => {}} />
      </View>

      <View style={styles.row}>
        <Badge label="Neutral" />
        <Badge label="Running" tone="accent" />
        <Badge label="Done" tone="ok" />
        <Badge label="Needs you" tone="warn" />
        <Badge label="Failed" tone="danger" />
        <Badge label="Connector" tone="teal" />
      </View>
      <View style={styles.row}>
        {['All', 'Pinned', 'Archived'].map((c) => (
          <Chip key={c} label={c} selected={chip === c} onPress={() => setChip(c)} />
        ))}
      </View>

      <Section title="Server" footer="The token is stored in the device keychain.">
        <ListRow title="Home server" subtitle="https://ow.example.com" onPress={() => {}} />
        <ListRow
          title="Work server"
          subtitle="http://192.168.1.10:8765"
          trailing={<Badge label="Active" tone="ok" />}
        />
        <ListRow title="Remove server" destructive onPress={() => {}} last />
      </Section>

      <SecretField label="Access token" placeholder="Paste the server token" />

      <Banner
        tone="warn"
        title="Reconnecting…"
        body="The server is not answering. Retrying in 4 s."
      />
      <Banner
        tone="accent"
        title="2 approvals waiting"
        action={{ label: 'Open Inbox', onPress: () => {} }}
      />

      <View style={styles.group}>
        <Skeleton width="60%" />
        <Skeleton />
        <Skeleton width="80%" />
      </View>

      <CodeBlock language="bash" code={'git status\nnpm test -- --ci'} />

      <EmptyState
        title="No sessions yet"
        body="Start a session to work with a coworker on this server."
        action={{ label: 'New session', onPress: () => {} }}
      />
      <ErrorState
        title="Could not load sessions"
        body="The server did not answer."
        onRetry={() => {}}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, paddingTop: 64, gap: space.lg },
  group: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
});
