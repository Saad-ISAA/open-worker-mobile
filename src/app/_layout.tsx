import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme as NavTheme } from 'expo-router';

import { ActiveServerProvider } from '@/features/servers/active-server';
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
  return (
    <ThemeProvider value={value}>
      {/* Follows the in-app appearance, which can differ from the system's. */}
      <StatusBar style={dark ? 'light' : 'dark'} />
      {children}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <AppThemeProvider>
          <ActiveServerProvider>
            <NavigationTheme>
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="connect" />
                <Stack.Screen name="session" />
                <Stack.Screen name="settings" />
                <Stack.Screen name="automation" />
                <Stack.Screen
                  name="signed-out"
                  options={{ presentation: 'fullScreenModal', gestureEnabled: false }}
                />
              </Stack>
            </NavigationTheme>
          </ActiveServerProvider>
        </AppThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
