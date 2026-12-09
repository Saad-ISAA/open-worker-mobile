import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Pdf from 'react-native-pdf';

import { ZoomableImage } from '@/components/zoomable-image';
import { WebView } from 'react-native-webview';

import { Markdown } from '@/components/markdown';
import { AppText, Banner, Button, ErrorState, ListRow, Section, Skeleton } from '@/components/ui';
import { readArtifact, type ArtifactContent } from '@/features/artifacts/api';
import { shareArtifact, writeToCache } from '@/features/artifacts/share';
import { useActiveServer } from '@/features/servers/active-server';
import { describeError } from '@/features/session/use-session';
import { useAppTheme } from '@/theme/theme-provider';
import { fonts, radius, space } from '@/theme/tokens';

/**
 * Agent-written HTML is untrusted: scripts may run, but nothing may load from the network
 * and the page may not navigate (the desktop's sandbox policy).
 */
/**
 * Both web views below use originWhitelist ['*'] on purpose: react-native-webview hands a URL
 * that is outside the whitelist to the system (Safari) without asking
 * onShouldStartLoadWithRequest, which would let a page send data out by navigating. With
 * '*', every request reaches the handler, which allows only the file itself.
 */
const HTML_CSP =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'\">";

const MAX_TABLE_ROWS = 500;

/** A folder entry must be a single plain name: never a path or a dot segment. */
function isPlainName(name: string): boolean {
  return !!name && name !== '.' && name !== '..' && !/[/\\]/.test(name);
}

function CsvTable({ text }: { text: string }) {
  const { colors, type } = useAppTheme();
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const first = lines[0] ?? '';
  // Same rule as the desktop: tab-separated only when the header has a tab and no comma.
  const sep = first.includes('\t') && !first.includes(',') ? '\t' : ',';
  const rows = lines.slice(0, MAX_TABLE_ROWS + 1).map((l) => l.split(sep));
  return (
    <ScrollView horizontal>
      <View style={[styles.table, { borderColor: colors.line }]}>
        {rows.map((r, i) => (
          <View key={i} style={[styles.tr, i === 0 && { backgroundColor: colors.paper }]}>
            {r.map((c, j) => (
              <Text
                key={j}
                style={[type.ui, styles.td, { color: colors.ink, borderColor: colors.line }]}
                numberOfLines={2}>
                {c}
              </Text>
            ))}
          </View>
        ))}
        {lines.length > MAX_TABLE_ROWS + 1 ? (
          <Text style={[type.meta, styles.td, { color: colors.muted }]}>
            Showing the first {MAX_TABLE_ROWS} rows.
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

/**
 * A PDF on iOS. WKWebView cannot load a data: URL through react-native-webview (it is
 * handed to loadFileURL and throws), so the PDF is written to its own cache folder and the
 * web view may read that one file and nothing else.
 */
function PdfView({ name, content }: { name: string; content: ArtifactContent }) {
  const file = useMemo(() => {
    try {
      return writeToCache(
        name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`,
        content,
        'pdf-preview',
      );
    } catch {
      return null;
    }
  }, [name, content]);
  if (!file)
    return <Banner tone="danger" title="Couldn't open this PDF" body="It can still be shared." />;
  if (Platform.OS === 'android')
    // Android's web view can't show PDFs; the system's own PDF renderer draws the pages.
    // Links inside the PDF are ignored, like on iOS.
    return (
      <Pdf
        source={{ uri: file.uri }}
        style={styles.web}
        trustAllCerts={false}
        enableAnnotationRendering={false}
        onPressLink={() => {}}
      />
    );
  return (
    <WebView
      source={{ uri: file.uri }}
      allowingReadAccessToURL={file.uri}
      style={styles.web}
      originWhitelist={['*']}
      javaScriptEnabled={false}
      allowFileAccess={false}
      setSupportMultipleWindows={false}
      incognito
      // Only the PDF itself; nothing it links to.
      onShouldStartLoadWithRequest={(req) => req.url === file.uri}
    />
  );
}

function Body({
  content,
  name,
}: {
  content: Extract<ArtifactContent, { ok: true }>;
  name: string;
}) {
  const { colors, type } = useAppTheme();
  const { id, path } = useLocalSearchParams<{ id: string; path: string }>();
  if (content.kind === 'folder' && 'entries' in content)
    return (
      <Section>
        {content.entries
          .filter((e) => isPlainName(e.name))
          .map((e, i) => (
            <ListRow
              key={e.name}
              title={e.dir ? `${e.name}/` : e.name}
              last={i === content.entries.length - 1}
              onPress={() =>
                router.push({
                  pathname: '/session/file',
                  params: { id, path: `${path}/${e.name}`, name: e.name },
                })
              }
            />
          ))}
      </Section>
    );
  if (content.kind === 'office')
    return (
      <Banner
        tone="warn"
        title="Word and PowerPoint files can't be opened here"
        body="The server has no download route for Office files. Ask the coworker to also save a PDF copy, which opens on the phone."
      />
    );
  if ('data_url' in content) {
    if (content.kind === 'image') return <ZoomableImage uri={content.data_url} label={name} />;
    if (content.kind === 'pdf')
      return content.data_url.startsWith('data:application/pdf;base64,') ? (
        <PdfView name={name} content={content} />
      ) : (
        <Banner tone="danger" title="This file isn't a PDF" body="It can still be shared." />
      );
    return (
      <Banner
        tone="accent"
        title="Spreadsheet"
        body="Use Share to open it in Numbers, Excel or Google Sheets."
      />
    );
  }
  if (!('content' in content)) return null;
  const truncated = content.truncated ? (
    <Banner
      tone="warn"
      title="Showing the first 500,000 characters"
      body="The server sends no more than that."
    />
  ) : null;
  if (content.kind === 'markdown')
    return (
      <>
        {truncated}
        <Markdown text={content.content} />
      </>
    );
  if (content.kind === 'csv')
    return (
      <>
        {truncated}
        <CsvTable text={content.content} />
      </>
    );
  if (content.kind === 'html')
    return (
      <WebView
        style={styles.web}
        originWhitelist={['*']}
        source={{ html: HTML_CSP + content.content }}
        javaScriptEnabled
        // Never navigate away from the file itself.
        onShouldStartLoadWithRequest={(req) => req.url === 'about:blank'}
        incognito
        allowFileAccess={false}
        setSupportMultipleWindows={false}
      />
    );
  return (
    <>
      {truncated}
      <ScrollView horizontal>
        <Text selectable style={[type.mono, { color: colors.ink, fontFamily: fonts.mono }]}>
          {content.content}
        </Text>
      </ScrollView>
    </>
  );
}

export default function FileViewerScreen() {
  const { id, path, name } = useLocalSearchParams<{ id: string; path: string; name?: string }>();
  const active = useActiveServer();
  const client = active.status === 'ready' ? active.client : null;
  const [content, setContent] = useState<ArtifactContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const title = useMemo(() => name || path.split('/').pop() || 'File', [name, path]);

  useEffect(() => {
    if (!client) return;
    let alive = true;
    readArtifact(client, id, path)
      .then((c) => alive && setContent(c))
      .catch((e) => alive && setError(describeError(e)));
    return () => {
      alive = false;
    };
  }, [client, id, path, reload]);

  const share = async () => {
    if (!content) return;
    setNote(null);
    try {
      await shareArtifact(title, content);
    } catch (e) {
      setNote(describeError(e));
    }
  };

  const copy = async () => {
    if (content?.ok && 'content' in content) {
      await Clipboard.setStringAsync(content.content);
      setNote('Copied.');
    }
  };

  if (error)
    return (
      <ErrorState
        title="Couldn't open the file"
        body={error}
        onRetry={() => setReload((r) => r + 1)}
      />
    );
  if (!content) return <Skeleton height={300} />;
  if (!content.ok) return <ErrorState title="Couldn't open the file" body={content.error} />;

  const shareable = 'content' in content || 'data_url' in content;
  const fills = content.kind === 'html' || content.kind === 'pdf' || content.kind === 'image';
  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title }} />
      <View style={styles.toolbar}>
        {shareable ? <Button title="Share" variant="secondary" onPress={share} /> : null}
        {'content' in content ? <Button title="Copy" variant="plain" onPress={copy} /> : null}
        <Button title="Reload" variant="plain" onPress={() => setReload((r) => r + 1)} />
      </View>
      {note ? (
        <AppText variant="meta" tone="muted" style={styles.note}>
          {note}
        </AppText>
      ) : null}
      {fills ? (
        <Body content={content} name={title} />
      ) : (
        <ScrollView contentContainerStyle={styles.page}>
          <Body content={content} name={title} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: space.lg, gap: space.md },
  toolbar: {
    flexDirection: 'row',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  note: { paddingHorizontal: space.lg },
  web: { flex: 1 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
  tr: { flexDirection: 'row' },
  td: { width: 140, padding: space.xs, borderWidth: StyleSheet.hairlineWidth },
});
