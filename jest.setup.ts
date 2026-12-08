// Native modules the tests touch indirectly.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// A small stand-in for the parts of Reanimated the app uses: the library's own mock
// needs a native worklets runtime.
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: { View },
    cancelAnimation: () => {},
    useAnimatedStyle: (fn: () => object) => fn(),
    useReducedMotion: () => true,
    useSharedValue: (value: unknown) => ({ value }),
    withRepeat: (v: unknown) => v,
    withTiming: (v: unknown) => v,
  };
});

// The keyboard library is native; in tests its views are plain Views.
jest.mock('react-native-keyboard-controller', () => {
  const { View } = require('react-native');
  return {
    KeyboardAvoidingView: View,
    KeyboardProvider: ({ children }: { children: unknown }) => children,
  };
});
