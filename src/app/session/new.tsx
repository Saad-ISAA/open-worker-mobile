import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { AppText, Banner, Button, Skeleton } from '@/components/ui';
import { useActiveServer } from '@/features/servers/active-server';
import { rememberLaunch } from '@/features/session/created-sessions';
import {
  defaultPersona,
  folderName,
  listPersonas,
  newSessionId,
  recentFolders,
  type Persona,
} from '@/features/session/new-session';
import { describeError } from '@/features/session/use-session';
import { useAppTheme } from '@/theme/theme-provider';
import { hitTarget, radius, space } from '@/theme/tokens';

const TEMP = '__temp__';

function Choice({
  icon,
  title,
  subtitle,
  selected,
  onPress,
  last,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
  last?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
        pressed && { backgroundColor: colors.chromePressed },
      ]}>
      <View style={[styles.tile, { backgroundColor: selected ? colors.accentSoft : colors.solid }]}>
        <Icon name={icon} size={17} color={selected ? colors.accent : colors.muted} />
      </View>
      <View style={styles.choiceText}>
        <AppText numberOfLines={1} style={styles.choiceTitle}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="meta" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {selected ? <Icon name="check" size={18} color={colors.accent} /> : null}
    </Pressable>
  );
}

/**
 * Starts a session the way the desktop's start panel does: pick a coworker and where it
 * works (a new temporary folder, or a recent project folder on the server), then talk in
 * the session itself.
 */
export default function NewSessionScreen() {
  const { colors } = useAppTheme();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [folders, setFolders] = useState<string[]>([]);
  const [agent, setAgent] = useState<string | undefined>();
  const [folder, setFolder] = useState(TEMP);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    let alive = true;
    listPersonas(client)
      .then((list) => {
        if (!alive) return;
        setPersonas(list);
        setAgent((a) => a ?? defaultPersona(list));
      })
      .catch(() => alive && setPersonas([]));
    recentFolders(client)
      .then((list) => alive && setFolders(list.slice(0, 8)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [client]);

  const start = async () => {
    if (!client) return;
    setBusy(true);
    setError(null);
    try {
      const id = newSessionId();
      let workspace = folder;
      if (folder === TEMP) {
        const temp = await client.post<{ ok: boolean; path: string }>('/v1/workspaces/temp', {
          session_id: id,
          git: true,
        });
        workspace = temp.path;
      }
      rememberLaunch(id, { workspace, ...(agent ? { agent } : {}) });
      router.replace({ pathname: '/session/[id]', params: { id, title: 'New session' } });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const chosen = personas?.find((p) => p.id === agent);

  return (
    <View style={[styles.fill, { backgroundColor: colors.chrome }]}>
      <Stack.Screen
        options={{
          title: 'New session',
          headerLeft: () => (
            <Pressable
              accessibilityRole="button"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/sessions'))}
              hitSlop={12}
              style={styles.cancel}>
              <AppText tone="accent">Cancel</AppText>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.page}>
        {error ? <Banner tone="danger" title="Couldn't start the session" body={error} /> : null}

        <View style={styles.block}>
          <AppText variant="label" tone="faint">
            Coworker
          </AppText>
          <View style={[styles.card, { backgroundColor: colors.canvas, borderColor: colors.line }]}>
            {personas === null ? (
              <View style={styles.loading}>
                <Skeleton height={44} />
                <Skeleton height={44} />
              </View>
            ) : personas.length === 0 ? (
              <AppText tone="muted" style={styles.note}>
                The server’s default coworker will be used.
              </AppText>
            ) : (
              personas.map((p, i) => (
                <Choice
                  key={p.id}
                  icon={p.requires_folder ? 'folder' : 'compose'}
                  title={p.name}
                  subtitle={p.tagline}
                  selected={p.id === agent}
                  onPress={() => setAgent(p.id)}
                  last={i === personas.length - 1}
                />
              ))
            )}
          </View>
        </View>

        <View style={styles.block}>
          <AppText variant="label" tone="faint">
            Works in
          </AppText>
          <View style={[styles.card, { backgroundColor: colors.canvas, borderColor: colors.line }]}>
            <Choice
              icon="add"
              title="A new temporary folder"
              subtitle="On the server. You can keep it as a project later."
              selected={folder === TEMP}
              onPress={() => setFolder(TEMP)}
              last={folders.length === 0}
            />
            {folders.map((f, i) => (
              <Choice
                key={f}
                icon="folder"
                title={folderName(f)}
                subtitle={f}
                selected={folder === f}
                onPress={() => setFolder(f)}
                last={i === folders.length - 1}
              />
            ))}
          </View>
          {chosen?.requires_folder && folder === TEMP ? (
            <AppText variant="meta" tone="muted">
              {chosen.name} works in a git repository. A new temporary folder starts as an empty
              one.
            </AppText>
          ) : null}
        </View>

        <Button title="Start" onPress={start} loading={busy} disabled={!client || busy} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { padding: space.lg, gap: space.xl, paddingBottom: space.xxl },
  cancel: { paddingHorizontal: space.sm, minHeight: hitTarget, justifyContent: 'center' },
  block: { gap: space.sm },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  loading: { padding: space.md, gap: space.sm },
  note: { padding: space.lg },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: hitTarget + 8,
  },
  tile: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: { flex: 1, gap: space.xxs },
  choiceTitle: { fontWeight: '500' },
});
