// Layout and type scales only. Theme colors live in constants/theme.ts.
import type { TextStyle } from 'react-native';

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, inset: 20, xl: 24, xxl: 32, xxxl: 40 };
export const radius = { small: 8, control: 12, card: 16, hero: 24, sheet: 24, pill: 999 };
export const sizing = { touch: 48, icon: 20, contentMax: 560 };
export const typography = { caption: 12, body: 14, subtitle: 18, title: 24, display: 30 };
export const shadow = {
  elevation: 2,
  shadowColor: '#0F172A',
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
};

export const iconSize = { small: 16, default: 20, medium: 24, large: 28, feature: 32 };
export const elevation = {
  none: { elevation: 0, shadowOpacity: 0 },
  subtle: { ...shadow, elevation: 1, shadowRadius: 5 },
  raised: shadow,
  floating: { ...shadow, elevation: 4, shadowOpacity: 0.12 },
};

const regular = 'Inter_400Regular';
const semi = 'Inter_600SemiBold';
const bold = 'Inter_700Bold';
function type(fontSize: number, lineHeight: number, fontFamily: string): TextStyle {
  return { fontSize, lineHeight, fontFamily };
}
const numeric: TextStyle = { fontVariant: ['tabular-nums'] };
export const textStyles = {
  display: type(32, 40, bold), screenTitle: type(24, 32, bold), sectionTitle: type(20, 28, bold),
  cardTitle: type(16, 24, semi), body: type(14, 22, regular), bodyStrong: type(14, 22, semi),
  label: type(13, 18, semi), caption: type(12, 18, regular),
  metricLarge: { ...type(28, 36, bold), ...numeric }, metric: { ...type(22, 28, bold), ...numeric },
  unit: type(12, 18, semi), button: type(14, 20, semi),
};
export type TextVariant = keyof typeof textStyles;
