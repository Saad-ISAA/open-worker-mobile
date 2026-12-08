import { dark, light, type Palette } from '../tokens';

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

type Key = keyof Palette;
// Text colors and the surfaces they sit on. WCAG AA: 4.5:1 for text.
const TEXT: Key[] = ['ink', 'muted', 'faint', 'accent', 'ok', 'warnInk', 'danger', 'tealInk'];
const SURFACES: Key[] = ['canvas', 'panel', 'paper', 'chrome'];
const PAIRS: [Key, Key][] = [
  ['onSolid', 'solid'],
  ['onAccent', 'accent'],
  ['accent', 'accentSoft'],
  ['ok', 'okSoft'],
  ['warnInk', 'warnSoft'],
  ['danger', 'dangerSoft'],
  ['tealInk', 'tealSoft'],
];

describe.each([
  ['light', light],
  ['dark', dark],
])('%s palette', (_name, p) => {
  it.each(TEXT.flatMap((t) => SURFACES.map((s) => [t, s] as [Key, Key])))(
    '%s on %s ≥ 4.5',
    (t, s) => {
      expect(contrast(p[t], p[s])).toBeGreaterThanOrEqual(4.5);
    },
  );
  it.each(PAIRS)('%s on %s ≥ 4.5', (t, s) => {
    expect(contrast(p[t], p[s])).toBeGreaterThanOrEqual(4.5);
  });
  it('placeholder on canvas ≥ 3', () => {
    expect(contrast(p.placeholder, p.canvas)).toBeGreaterThanOrEqual(3);
  });
});
