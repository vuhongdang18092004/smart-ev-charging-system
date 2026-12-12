import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme as useNativeColorScheme } from 'react-native';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedColorScheme = 'light' | 'dark';

const STORAGE_KEY = '@chargeops/theme-preference';

interface ThemeContextValue {
  preference: ThemePreference;
  colorScheme: ResolvedColorScheme;
  setPreference: (next: ThemePreference) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const nativeScheme = useNativeColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const changedLocally = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (!active || changedLocally.current) return;
        if (stored === 'system' || stored === 'light' || stored === 'dark') {
          setPreferenceState(stored);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    changedLocally.current = true;
    setPreferenceState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const systemResolved: ResolvedColorScheme = nativeScheme === 'dark' ? 'dark' : 'light';
  const colorScheme: ResolvedColorScheme = preference === 'system' ? systemResolved : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, colorScheme, setPreference }),
    [preference, colorScheme, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const ctx = useContext(ThemeContext);
  const nativeScheme = useNativeColorScheme();
  if (ctx) return ctx;
  const fallback: ResolvedColorScheme = nativeScheme === 'dark' ? 'dark' : 'light';
  return {
    preference: 'system' as ThemePreference,
    colorScheme: fallback,
    setPreference: () => undefined,
  };
}
