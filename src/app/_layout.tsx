import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme as NavTheme } from 'expo-router';

import { AppThemeProvider, useAppTheme } from '@/theme/theme-provider';

function NavigationTheme({ children }: { children: React.ReactNode }) {
  const { dark, colors } = useAppTheme();
  const base = dark ? DarkTheme : DefaultTheme;
  const value: NavTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.canvas,
      card: colors.chrome,
      text: colors.ink,
      border: colors.line,
      notification: colors.danger,
    },
  };
  return <ThemeProvider value={value}>{children}</ThemeProvider>;
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <NavigationTheme>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
        </Stack>
      </NavigationTheme>
    </AppThemeProvider>
  );
}
