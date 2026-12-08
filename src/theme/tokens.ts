// Design tokens, ported from the desktop client's surfaces/gui/src/styles.css
// (MIT License, Copyright (c) 2024 Andrew Ng) so the app keeps the same identity:
// the cobalt accent, the warm-neutral inks and the semantic ok/warn/danger/teal pairs.
//
// Mobile changes: a few values are adjusted so every text/surface pair meets WCAG AA
// (light faint, light placeholder, dark faint, dark placeholder, dark accentSoft; checked by
// __tests__/contrast.test.ts). The type scale is larger (the desktop's 14 px body reads small on a
// phone), and it is multiplied by the OS font scale through React Native's default
// `allowFontScaling`. Fonts are the platform's own (SF / Roboto) and its monospace.

import { Platform } from 'react-native';

export interface Palette {
  /** Washes and chips over panel or canvas. */
  paper: string;
  panel: string;
  /** The reading column. */
  canvas: string;
  /** App chrome: tab bar, headers. */
  chrome: string;
  chromePressed: string;
  placeholder: string;
  ink: string;
  muted: string;
  faint: string;
  line: string;
  lineStrong: string;
  accent: string;
  accentSoft: string;
  /** Text on an accent fill. */
  onAccent: string;
  ok: string;
  okSoft: string;
  okLine: string;
  okDot: string;
  warnInk: string;
  warnSoft: string;
  danger: string;
  dangerSoft: string;
  tealInk: string;
  tealLine: string;
  tealSoft: string;
  /** The user's message bubble. */
  solid: string;
  onSolid: string;
  scrim: string;
}

export const light: Palette = {
  paper: '#f3f4f6',
  panel: '#ffffff',
  canvas: '#ffffff',
  chrome: '#fafafa',
  chromePressed: '#e9ebee',
  placeholder: '#8a9099',
  ink: '#17191c',
  muted: '#4d535c',
  faint: '#646a74',
  line: '#e8eaed',
  lineStrong: '#d8dce1',
  accent: '#2563eb',
  accentSoft: '#e9f0fd',
  onAccent: '#ffffff',
  ok: '#2f7d57',
  okSoft: '#eef6f0',
  okLine: '#cfe6d6',
  okDot: '#3f9c5a',
  warnInk: '#92400e',
  warnSoft: '#fef3c7',
  danger: '#b91c1c',
  dangerSoft: '#f9e7e5',
  tealInk: '#0f766e',
  tealLine: '#cfebea',
  tealSoft: '#edfafa',
  solid: '#f0f1f4',
  onSolid: '#1f2227',
  scrim: 'rgba(29, 27, 24, 0.32)',
};

export const dark: Palette = {
  paper: '#131417',
  panel: '#1c1e22',
  canvas: '#191b1f',
  chrome: '#16171b',
  chromePressed: '#212329',
  placeholder: '#80868e',
  ink: '#e6e8eb',
  muted: '#9aa1ab',
  faint: '#8a9099',
  line: '#2a2d33',
  lineStrong: '#3a3e46',
  accent: '#4c8dff',
  accentSoft: '#18253d',
  onAccent: '#0b1220',
  ok: '#58b07f',
  okSoft: '#1a2b21',
  okLine: '#2c4736',
  okDot: '#4dac72',
  warnInk: '#e8b04b',
  warnSoft: '#36280f',
  danger: '#f07067',
  dangerSoft: '#3d2422',
  tealInk: '#46c0b2',
  tealLine: '#1f4a45',
  tealSoft: '#11302d',
  solid: '#2e3138',
  onSolid: '#e6e8eb',
  scrim: 'rgba(0, 0, 0, 0.5)',
};

export type TextSize = 'small' | 'default' | 'large';

export interface TypeStep {
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '500' | '600';
  letterSpacing?: number;
}

export interface TypeScale {
  title: TypeStep;
  heading: TypeStep;
  body: TypeStep;
  ui: TypeStep;
  meta: TypeStep;
  label: TypeStep;
  mono: TypeStep;
}

function scale(body: number): TypeScale {
  // Same proportions as the desktop scale, anchored on the body size.
  const r = (n: number) => Math.round(n);
  return {
    title: { fontSize: r(body + 6), lineHeight: r((body + 6) * 1.25), fontWeight: '600' },
    heading: {
      fontSize: r(body + 2),
      lineHeight: r((body + 2) * 1.3),
      fontWeight: '600',
      letterSpacing: -0.2,
    },
    body: { fontSize: body, lineHeight: r(body * 1.5), fontWeight: '400' },
    ui: { fontSize: body - 1, lineHeight: r((body - 1) * 1.4), fontWeight: '400' },
    meta: { fontSize: body - 3, lineHeight: r((body - 3) * 1.4), fontWeight: '400' },
    label: { fontSize: body - 4, lineHeight: r((body - 4) * 1.35), fontWeight: '500' },
    mono: { fontSize: body - 3, lineHeight: r((body - 3) * 1.5), fontWeight: '400' },
  };
}

export const typeScales: Record<TextSize, TypeScale> = {
  small: scale(15),
  default: scale(16),
  large: scale(17),
};

export const fonts = {
  sans: Platform.select({ ios: 'System', default: 'sans-serif' }),
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
};

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;
/** Minimum touch target (Apple HIG 44 pt, Material 48 dp). */
export const hitTarget = 44;
