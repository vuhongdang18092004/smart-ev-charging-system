import { useContext } from 'react';
import { useColorScheme as useNativeColorScheme } from 'react-native';
import { ThemeContext } from '@/src/providers/ThemeProvider';

export function useColorScheme() {
  const ctx = useContext(ThemeContext);
  const native = useNativeColorScheme();
  if (ctx) return ctx.colorScheme;
  return native === 'dark' ? 'dark' : 'light';
}
