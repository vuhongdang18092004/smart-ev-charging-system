import { Platform } from 'react-native';

const tintColorLight = '#047857';
const tintColorDark = '#34D399';

export const Colors = {
  light: {
    text: '#0F172A',
    background: '#F4F7FB',
    surface: '#FFFFFF',
    subtle: '#EAF1F8',
    outline: '#CBD5E1',
    onTint: '#FFFFFF',
    success: '#DCFCE7',
    danger: '#B91C1C',
    dangerSurface: '#FEE2E2',
    warning: '#B45309',
    tint: tintColorLight,
    icon: '#475569',
    tabIconDefault: '#64748B',
    tabIconSelected: tintColorLight,
  },
  dark: {
    text: '#F8FAFC',
    background: '#090E1A',
    surface: '#111827',
    subtle: '#1E293B',
    outline: '#334155',
    onTint: '#022C22',
    success: '#064E3B',
    danger: '#FCA5A5',
    dangerSurface: '#450A0A',
    warning: '#FBBF24',
    tint: tintColorDark,
    icon: '#94A3B8',
    tabIconDefault: '#94A3B8',
    tabIconSelected: tintColorDark,
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
