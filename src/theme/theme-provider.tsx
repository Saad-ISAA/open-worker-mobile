import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { dark, light, typeScales, type Palette, type TextSize, type TypeScale } from './tokens';

/** Appearance, per device like the desktop: light, dark, or follow the system. */
export type ThemePref = 'light' | 'dark' | 'auto';

export interface Theme {
  dark: boolean;
  colors: Palette;
  type: TypeScale;
  pref: ThemePref;
  textSize: TextSize;
  setPref(pref: ThemePref): void;
  setTextSize(size: TextSize): void;
}

const THEME_KEY = 'ow.pref.theme';
const TEXT_SIZE_KEY = 'ow.pref.textSize';

const ThemeContext = createContext<Theme | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('auto');
  const [textSize, setTextSizeState] = useState<TextSize>('default');

  useEffect(() => {
    let alive = true;
    Promise.all([AsyncStorage.getItem(THEME_KEY), AsyncStorage.getItem(TEXT_SIZE_KEY)])
      .then(([t, s]) => {
        if (!alive) return;
        if (t === 'light' || t === 'dark') setPrefState(t);
        if (s === 'small' || s === 'large') setTextSizeState(s);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const theme = useMemo<Theme>(() => {
    const isDark = pref === 'dark' || (pref === 'auto' && system === 'dark');
    return {
      dark: isDark,
      colors: isDark ? dark : light,
      type: typeScales[textSize],
      pref,
      textSize,
      setPref(next) {
        setPrefState(next);
        (next === 'auto'
          ? AsyncStorage.removeItem(THEME_KEY)
          : AsyncStorage.setItem(THEME_KEY, next)
        ).catch(() => {});
      },
      setTextSize(next) {
        setTextSizeState(next);
        (next === 'default'
          ? AsyncStorage.removeItem(TEXT_SIZE_KEY)
          : AsyncStorage.setItem(TEXT_SIZE_KEY, next)
        ).catch(() => {});
      },
    };
  }, [pref, textSize, system]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

/** The current theme. Outside the provider (tests), a light default theme. */
export function useAppTheme(): Theme {
  const ctx = useContext(ThemeContext);
  return (
    ctx ?? {
      dark: false,
      colors: light,
      type: typeScales.default,
      pref: 'auto',
      textSize: 'default',
      setPref() {},
      setTextSize() {},
    }
  );
}
