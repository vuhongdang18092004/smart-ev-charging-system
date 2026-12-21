import { Platform } from 'react-native';

const tintColorLight = '#047857';
const tintColorDark = '#34D399';

// Keep Colors string-only for useThemeColor. Legacy keys retain their original roles.
export const brand = {
  emerald: '#087F5B', teal: '#14B8A6', blue: '#2563EB',
  violet: '#7C3AED', amber: '#F59E0B', coral: '#EF4444',
};

const legacy = {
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

function palette(dark: boolean) {
  const base = dark ? legacy.dark : legacy.light;
  const primary = dark ? base.tint : brand.emerald;
  const disabledText = dark ? '#A6B5C9' : '#52637A';
  return {
    ...base,
    primary, onPrimary: base.onTint, primaryPressed: dark ? '#2CBF89' : '#056348',
    membershipSurface: dark ? '#09382E' : '#084D3D',
    membershipAccent: '#F5DEAC',
    primarySurface: dark ? '#073B31' : '#E1F7EF',
    secondary: dark ? '#2DD4BF' : brand.teal, onSecondary: '#0F172A',
    secondarySurface: dark ? '#103B39' : '#CCFBF1',
    surfaceSubtle: base.subtle, surfaceElevated: dark ? '#182235' : base.surface,
    surfaceSelected: dark ? '#073B31' : '#ECFDF5',
    overlay: dark ? 'rgba(0,0,0,0.64)' : 'rgba(9,14,26,0.48)',
    textPrimary: base.text, textSecondary: dark ? '#CBD5E1' : base.icon,
    textMuted: dark ? base.icon : '#52637A', textDisabled: disabledText,
    textInverse: dark ? '#0F172A' : '#FFFFFF',
    border: base.outline, borderStrong: dark ? '#8294AE' : '#64748B',
    borderFocused: primary, borderSelected: primary, borderSecondary: dark ? '#2DD4BF' : '#115E59',
    divider: dark ? '#293548' : '#E2E8F0',
    disabledSurface: dark ? '#253247' : '#E2E8F0', disabledText,
    pressedSurface: dark ? '#24344A' : '#E2E8F0', focusRing: primary,
  };
}

export const Colors = { light: palette(false), dark: palette(true) };
function pair(foreground: string, background: string, border = foreground) {
  return { foreground, background, border };
}

function tones(mode: keyof typeof Colors) {
  const c = Colors[mode];
  const dark = mode === 'dark';
  const info = dark ? pair('#93C5FD', '#172B50', '#60A5FA') : pair('#1D4ED8', '#DBEAFE', brand.blue);
  const violet = dark ? pair('#C4B5FD', '#2E1C50', '#A78BFA') : pair('#6D28D9', '#EDE9FE', brand.violet);
  const warning = dark ? pair('#FCD34D', '#422B0E') : pair('#92400E', '#FEF3C7');
  const danger = pair(c.danger, c.dangerSurface);
  const energy = pair(dark ? '#5EEAD4' : '#115E59', c.secondarySurface);
  return {
    neutral: pair(c.textSecondary, c.surfaceSubtle, c.borderStrong),
    brand: pair(dark ? '#6EE7B7' : '#056348', c.primarySurface, c.primary),
    selected: pair(dark ? '#6EE7B7' : '#056348', c.surfaceSelected, c.borderSelected),
    success: pair(dark ? '#6EE7B7' : '#046044', c.success),
    info, warning, danger, energy, vehicle: energy, battery: warning, batteryLow: danger,
    batteryReserve: warning, batteryTarget: energy, chargingAC: info, gps: info,
    chargingDC: violet, ai: violet, vip: warning,
  };
}

export const Tones = { light: tones('light'), dark: tones('dark') };
export type Tone = keyof typeof Tones.light;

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
