import { SymbolView } from 'expo-symbols';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

/**
 * One icon set for the whole app: SF Symbols on iOS, Material Symbols on Android.
 * Names are ours, so screens never mention a platform.
 */
const ICONS = {
  back: { ios: 'chevron.left', android: 'arrow_back_ios_new' },
  compose: { ios: 'square.and.pencil', android: 'edit_square' },
  chevronDown: { ios: 'chevron.down', android: 'expand_more' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right' },
  check: { ios: 'checkmark', android: 'check' },
  add: { ios: 'plus', android: 'add' },
  settings: { ios: 'gearshape', android: 'settings' },
  search: { ios: 'magnifyingglass', android: 'search' },
  file: { ios: 'doc.text', android: 'description' },
  more: { ios: 'ellipsis', android: 'more_horiz' },
  close: { ios: 'xmark', android: 'close' },
  send: { ios: 'arrow.up', android: 'arrow_upward' },
  stop: { ios: 'stop.fill', android: 'stop' },
  folder: { ios: 'folder', android: 'folder' },
  server: { ios: 'server.rack', android: 'dns' },
  key: { ios: 'key', android: 'key' },
  info: { ios: 'info.circle', android: 'info' },
  globe: { ios: 'globe', android: 'language' },
  photo: { ios: 'photo', android: 'image' },
  clock: { ios: 'clock', android: 'schedule' },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 22,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SymbolView
      name={ICONS[name]}
      size={size}
      tintColor={color}
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
