import { lexer, type Token, type Tokens } from 'marked';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';

import { useAppTheme } from '@/theme/theme-provider';
import { fonts, radius, space } from '@/theme/tokens';

/**
 * Markdown from the assistant rendered as native text: headings, emphasis, inline and block
 * code, lists, quotes, tables, rules and links. Raw HTML is shown as text, never rendered.
 * Links open only for http(s) and mailto; anything else is shown but not followed.
 */
/** The text color the blocks use: ink for answers, muted for narration inside a step group. */
const InkContext = createContext<'ink' | 'muted'>('ink');

function useInk(): string {
  const { colors } = useAppTheme();
  return colors[useContext(InkContext)];
}

export function Markdown({ text, muted = false }: { text: string; muted?: boolean }) {
  const tokens = useMemo(() => {
    try {
      return lexer(text, { gfm: true });
    } catch {
      return null;
    }
  }, [text]);
  const { type, colors } = useAppTheme();
  const ink = muted ? colors.muted : colors.ink;
  if (!tokens) return <Text style={[type.body, { color: ink }]}>{text}</Text>;
  return (
    <InkContext.Provider value={muted ? 'muted' : 'ink'}>
      <View style={styles.blocks}>
        {tokens.map((t, i) => (
          <Block key={i} token={t} />
        ))}
      </View>
    </InkContext.Provider>
  );
}

function safeOpen(href: string) {
  if (/^(https?:|mailto:)/i.test(href)) Linking.openURL(href).catch(() => {});
}

function Inline({ tokens, base }: { tokens?: Token[]; base?: TextStyle }): ReactNode {
  const { colors } = useAppTheme();
  if (!tokens) return null;
  return tokens.map((t, i) => {
    switch (t.type) {
      case 'strong':
        return (
          <Text key={i} style={[base, styles.bold]}>
            <Inline tokens={(t as Tokens.Strong).tokens} base={{ ...base, ...styles.bold }} />
          </Text>
        );
      case 'em':
        return (
          <Text key={i} style={[base, styles.italic]}>
            <Inline tokens={(t as Tokens.Em).tokens} base={{ ...base, ...styles.italic }} />
          </Text>
        );
      case 'del':
        return (
          <Text key={i} style={[base, styles.strike]}>
            <Inline tokens={(t as Tokens.Del).tokens} base={{ ...base, ...styles.strike }} />
          </Text>
        );
      case 'codespan':
        return (
          <Text
            key={i}
            style={[
              base,
              styles.code,
              {
                backgroundColor: colors.paper,
                fontFamily: fonts.mono,
                fontSize: Math.round((base?.fontSize ?? 16) * 0.86),
              },
            ]}>
            {(t as Tokens.Codespan).text}
          </Text>
        );
      case 'link': {
        const l = t as Tokens.Link;
        return (
          <Text
            key={i}
            style={[base, { color: colors.accent }]}
            accessibilityRole="link"
            onPress={() => safeOpen(l.href)}>
            <Inline tokens={l.tokens} base={base} />
          </Text>
        );
      }
      case 'br':
        return <Text key={i}>{'\n'}</Text>;
      case 'text': {
        const tt = t as Tokens.Text;
        return tt.tokens ? (
          <Inline key={i} tokens={tt.tokens} base={base} />
        ) : (
          <Text key={i} style={base}>
            {decode(tt.text)}
          </Text>
        );
      }
      case 'checkbox':
        // A task item's box: the list bullet already shows it.
        return null;
      case 'escape':
        return (
          <Text key={i} style={base}>
            {(t as Tokens.Escape).text}
          </Text>
        );
      default:
        return (
          <Text key={i} style={base}>
            {'raw' in t ? decode(String(t.raw)) : ''}
          </Text>
        );
    }
  });
}

/**
 * marked keeps HTML entities in text; show them as the characters they stand for. A single
 * newline inside a paragraph is a soft break in markdown, so it reads as a space.
 */
function decode(s: string): string {
  return s
    .replace(/\n/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function Block({ token }: { token: Token }): ReactNode {
  const { colors, type } = useAppTheme();
  const ink = useInk();
  const body: TextStyle = { ...type.body, color: ink };
  switch (token.type) {
    case 'space':
    case 'checkbox': // A task item's box: the list bullet already shows it.
      return null;
    case 'heading': {
      const h = token as Tokens.Heading;
      const style =
        h.depth === 1
          ? { ...type.title, fontWeight: '600' as const }
          : h.depth === 2
            ? { ...type.heading, fontWeight: '600' as const }
            : { ...type.body, fontWeight: '600' as const };
      return (
        <Text accessibilityRole="header" style={[style, styles.heading, { color: ink }]}>
          <Inline tokens={h.tokens} base={{ ...style, color: ink }} />
        </Text>
      );
    }
    case 'paragraph':
      return (
        <Text style={body} selectable>
          <Inline tokens={(token as Tokens.Paragraph).tokens} base={body} />
        </Text>
      );
    case 'text': {
      const t = token as Tokens.Text;
      return (
        <Text style={body} selectable>
          {t.tokens ? <Inline tokens={t.tokens} base={body} /> : decode(t.text)}
        </Text>
      );
    }
    case 'code': {
      const c = token as Tokens.Code;
      return (
        <View style={[styles.codeBlock, { backgroundColor: colors.paper }]}>
          {c.lang ? <Text style={[type.label, { color: colors.faint }]}>{c.lang}</Text> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Text selectable style={[type.mono, { color: ink, fontFamily: fonts.mono }]}>
              {c.text}
            </Text>
          </ScrollView>
        </View>
      );
    }
    case 'blockquote':
      return (
        <View style={[styles.quote, { borderLeftColor: colors.lineStrong }]}>
          {(token as Tokens.Blockquote).tokens.map((t, i) => (
            <Block key={i} token={t} />
          ))}
        </View>
      );
    case 'list': {
      const l = token as Tokens.List;
      const start = typeof l.start === 'number' ? l.start : 1;
      return (
        <View style={styles.list}>
          {l.items.map((item, i) => (
            <View key={i} style={styles.listItem}>
              <Text style={[body, styles.bullet, { color: colors.faint }]}>
                {item.task ? (item.checked ? '☑' : '☐') : l.ordered ? `${start + i}.` : '•'}
              </Text>
              <View style={styles.flex}>
                {item.tokens.map((t, j) => (
                  <Block key={j} token={t} />
                ))}
              </View>
            </View>
          ))}
        </View>
      );
    }
    case 'table': {
      const t = token as Tokens.Table;
      const cell = (c: Tokens.TableCell, header: boolean, k: number) => (
        <View key={k} style={[styles.cell, { borderColor: colors.line }]}>
          <Text style={[type.ui, { color: header ? colors.muted : ink }, header && styles.th]}>
            <Inline tokens={c.tokens} base={{ ...type.ui, color: header ? colors.muted : ink }} />
          </Text>
        </View>
      );
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.table}>
            <View style={styles.tr}>{t.header.map((c, k) => cell(c, true, k))}</View>
            {t.rows.map((r, i) => (
              <View key={i} style={styles.tr}>
                {r.map((c, k) => cell(c, false, k))}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    }
    case 'hr':
      return <View style={[styles.hr, { backgroundColor: colors.line }]} />;
    case 'html':
      // Never render HTML: show it as plain text.
      return <Text style={body}>{(token as Tokens.HTML).text}</Text>;
    default:
      return 'raw' in token ? <Text style={body}>{String(token.raw)}</Text> : null;
  }
}

const styles = StyleSheet.create({
  blocks: { gap: space.sm },
  flex: { flex: 1 },
  bold: { fontWeight: '600' },
  th: { fontWeight: '500' },
  heading: { marginTop: space.sm, letterSpacing: -0.1 },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  code: { borderRadius: radius.sm, paddingHorizontal: 3 },
  codeBlock: {
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.xs,
  },
  quote: { borderLeftWidth: 3, paddingLeft: space.md, gap: space.xs },
  list: { gap: space.xs },
  listItem: { flexDirection: 'row', gap: space.sm },
  bullet: { minWidth: 18 },
  table: {},
  tr: { flexDirection: 'row' },
  cell: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    width: 150,
  },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: space.sm },
});
