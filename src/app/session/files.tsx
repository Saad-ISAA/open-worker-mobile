import { parseServerTime } from '@openworker-mobile/protocol';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { AppText, Button, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { formatSize, listArtifacts, type Artifact } from '@/features/artifacts/api';
import { isOffice, pdfCopyRequest } from '@/features/artifacts/office';
import { useActiveServer } from '@/features/servers/active-server';
import { offerDraft } from '@/features/session/created-sessions';
import { describeError } from '@/features/session/use-session';
import { compactAge } from '@/features/sessions/list-model';
import { usePolled } from '@/hooks/use-polled';
import { useAppTheme } from '@/theme/theme-provider';
import type { Palette } from '@/theme/tokens';
import { hitTarget, radius, space } from '@/theme/tokens';

function age(m?: number | string): string {
  if (m === undefined) return '';
  const ms = typeof m === 'number' ? m * 1000 : parseServerTime(m);
  return Number.isNaN(ms) ? '' : compactAge(new Date(ms).toISOString());
}

/** The short tag on each file's tile, and how the app opens that kind. */
const KIND: Record<string, { tag: string; hint: string }> = {
  html: { tag: 'HTML', hint: 'Web page, opens offline' },
  pdf: { tag: 'PDF', hint: 'Page view' },
  sheet: { tag: 'XLSX', hint: 'Table' },
  csv: { tag: 'CSV', hint: 'Table' },
  markdown: { tag: 'MD', hint: 'Formatted text' },
  image: { tag: 'IMG', hint: 'Image' },
  code: { tag: 'CODE', hint: 'Code' },
  text: { tag: 'TXT', hint: 'Text' },
  office: { tag: 'DOC', hint: '' },
};

function officeTag(name: string): string {
  const ext = name.split('.').pop()?.toUpperCase() ?? '';
  return ext.length > 0 && ext.length <= 4 ? ext : 'DOC';
}

function tileColors(c: Palette, kind: string): { bg: string; fg: string } {
  switch (kind) {
    case 'html':
      return { bg: c.accentSoft, fg: c.accent };
    case 'pdf':
      return { bg: c.dangerSoft, fg: c.danger };
    case 'sheet':
    case 'csv':
      return { bg: c.okSoft, fg: c.ok };
    case 'image':
      return { bg: c.tealSoft, fg: c.tealInk };
    case 'office':
      return { bg: c.warnSoft, fg: c.warnInk };
    default:
      return { bg: c.paper, fg: c.muted };
  }
}

function FileRow({ file, onPress }: { file: Artifact; onPress?: () => void }) {
  const { colors } = useAppTheme();
  const kind = KIND[file.kind] ?? { tag: 'FILE', hint: '' };
  const tag = file.kind === 'office' ? officeTag(file.name) : kind.tag;
  const tile = tileColors(colors, file.kind);
  const detail = [kind.hint, formatSize(file.size), age(file.modified_at)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${file.name}, ${detail}`}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.chromePressed }]}>
      <View style={[styles.tile, { backgroundColor: tile.bg }]}>
        <AppText variant="label" style={[styles.tag, { color: tile.fg }]}>
          {tag}
        </AppText>
      </View>
      <View style={styles.rowText}>
        <AppText numberOfLines={1} style={styles.medium}>
          {file.name}
        </AppText>
        <AppText variant="meta" tone="muted" numberOfLines={1}>
          {detail}
        </AppText>
      </View>
    </Pressable>
  );
}

type FileSection = { key: 'app' | 'office'; title: string; data: Artifact[] };

/** The files a session produced (the server lists up to 80, newest first). */
export default function SessionFilesScreen() {
  const { colors } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const fetcher = useMemo(() => (client ? () => listArtifacts(client, id) : null), [client, id]);
  const { data, error, loading, refreshing, refresh } = usePolled(fetcher, 15_000);

  const sections = useMemo<FileSection[]>(() => {
    const files = data ?? [];
    const inApp = files.filter((f) => !isOffice(f));
    const office = files.filter(isOffice);
    const out: FileSection[] = [];
    if (inApp.length) out.push({ key: 'app', title: 'Opens in the app', data: inApp });
    if (office.length)
      out.push({ key: 'office', title: 'Word, Excel and PowerPoint', data: office });
    return out;
  }, [data]);
  const office = sections.find((s) => s.key === 'office')?.data ?? [];

  const open = (f: Artifact) =>
    router.push({ pathname: '/session/file', params: { id, path: f.path, name: f.name } });

  const askForPdfs = () => {
    offerDraft(id, pdfCopyRequest(office));
    router.back();
  };

  if (loading && !data) return <Skeleton height={200} />;
  if (error && !data)
    return <ErrorState title="Couldn't load files" body={describeError(error)} onRetry={refresh} />;

  return (
    <SectionList
      style={{ backgroundColor: colors.canvas }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      sections={sections}
      keyExtractor={(a) => a.path}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      renderSectionHeader={({ section }) => (
        <AppText variant="label" tone="faint" style={styles.sectionHeader}>
          {section.title}
        </AppText>
      )}
      renderItem={({ item }) => (
        <FileRow file={item} onPress={isOffice(item) ? undefined : () => open(item)} />
      )}
      renderSectionFooter={({ section }) =>
        section.key === 'office' ? (
          <View style={[styles.note, { backgroundColor: colors.chrome, borderColor: colors.line }]}>
            <AppText variant="ui" style={styles.noteTitle}>
              These don’t open on the phone yet
            </AppText>
            <AppText variant="meta" tone="muted">
              The server can’t send Office files to the app. The coworker can save PDF copies, which
              open here. This puts the request in your message box to review.
            </AppText>
            <Button title="Ask for PDF copies" onPress={askForPdfs} />
          </View>
        ) : null
      }
      ListEmptyComponent={
        <EmptyState
          title="No files yet"
          body="Files the coworker writes in this session's folder show up here."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  page: { paddingBottom: space.xl },
  sectionHeader: { paddingHorizontal: space.xl - 4, paddingTop: space.lg, paddingBottom: space.xs },
  row: {
    minHeight: hitTarget + 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl - 4,
    paddingVertical: space.sm + 2,
  },
  tile: {
    width: 38,
    height: 38,
    borderRadius: radius.md - 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tag: { fontWeight: '600', fontSize: 10, lineHeight: 12 },
  rowText: { flex: 1, gap: 2 },
  medium: { fontWeight: '500' },
  note: {
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.lg - 2,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    gap: space.sm,
  },
  noteTitle: { fontWeight: '600' },
});
