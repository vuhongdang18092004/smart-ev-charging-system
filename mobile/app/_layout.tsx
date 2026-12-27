import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo } from 'react';
import { StatusBar } from 'expo-status-bar';
import { LogBox, Platform } from 'react-native';
import 'react-native-reanimated';

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { AuthStatusScreen } from '@/src/features/auth/screens/AuthStatusScreen';
import { VEHICLE_COPY } from '@/src/features/vehicles/constants';
import { AuthProvider, useAuth } from '@/src/providers/AuthProvider';
import { AppThemeProvider } from '@/src/providers/ThemeProvider';
import { describeApiError } from '@/src/lib/api/apiError';
import { createDevLogger, isDevelopmentLogging } from '@/src/lib/logging/devLogger';

const queryLog = createDevLogger('Query');
if (isDevelopmentLogging) LogBox.ignoreLogs([/^\[ChargeOps\]/]);

function createSessionQueryClient(sessionKey: string) {
  return new QueryClient({
    queryCache: isDevelopmentLogging ? new QueryCache({
      onError: (error) => queryLog.warn('query failed', { operation: 'query', ...describeApiError(error) }),
    }) : undefined,
    mutationCache: isDevelopmentLogging ? new MutationCache({
      onError: (error) => queryLog.warn('mutation failed', { operation: 'mutation', ...describeApiError(error) }),
    }) : undefined,
    defaultOptions: { queries: { staleTime: 20_000, retry: false, meta: { sessionKey } } },
  });
}

function SessionQueries({ children, sessionKey }: { children: React.ReactNode; sessionKey: string }) {
  const client = useMemo(() => createSessionQueryClient(sessionKey), [sessionKey]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function RootNavigator() {
  const colorScheme = useColorScheme();
  const baseTheme = colorScheme === 'dark' ? DarkTheme : DefaultTheme;
  const colors = Colors[colorScheme];
  const theme = { ...baseTheme, colors: { ...baseTheme.colors, primary: colors.tint, background: colors.background,
    card: colors.surface, text: colors.text, border: colors.outline } };
  const { state, restore } = useAuth();

  return (
    <ThemeProvider value={theme}>
      <SessionQueries sessionKey={state.status === 'authenticated' ? state.user.id : 'guest'}>
      {Platform.OS === 'web' ? <AuthStatusScreen web /> : state.status === 'loading' ? <AuthStatusScreen /> :
        state.status === 'error' ? <AuthStatusScreen error={state.error} retry={() => void restore().catch(() => undefined)} /> : (
          <Stack>
            <Stack.Protected guard={state.status === 'anonymous'}>
              <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={state.status === 'authenticated'}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="vip" options={{ title: 'ChargeOps VIP' }} />
              <Stack.Screen name="vip-payment" options={{ title: 'Thanh toán VIP' }} />
              <Stack.Screen name="payment-history" options={{ title: 'Lịch sử thanh toán' }} />
              <Stack.Screen name="vehicles" options={{ title: VEHICLE_COPY.title }} />
              <Stack.Screen name="stations/[id]" options={{ title: DRIVER_COPY.stationDetail }} />
              <Stack.Screen name="news/[slug]" options={{ title: DRIVER_COPY.article }} />
              <Stack.Screen name="saved-trips" options={{ title: "Hành trình đã lưu" }} />
              <Stack.Screen name="saved-trips/[id]" options={{ title: "Chi tiết hành trình" }} />
              <Stack.Screen name="trip-suggestion-results" options={{ title: 'Kết quả gợi ý' }} />
              <Stack.Screen name="favorites" options={{ title: 'Trạm sạc yêu thích' }} />
              <Stack.Screen name="help/index" options={{ title: 'Trung tâm trợ giúp' }} />
              <Stack.Screen name="help/category/[category]" options={{ title: 'Danh mục trợ giúp' }} />
              <Stack.Screen name="help/article/[id]" options={{ title: 'Bài hướng dẫn' }} />
              <Stack.Screen name="station-list" options={{ headerShown: false }} />
              <Stack.Screen name="station-map" options={{ title: 'Bản đồ trạm sạc' }} />
              <Stack.Screen name="stations/[id]/feedback" options={({ route }) => ({
                title: (route.params as { mode?: string } | undefined)?.mode === 'report' ? 'Báo cáo sự cố trạm' : 'Đánh giá trạm sạc',
              })} />
              <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
            </Stack.Protected>
          </Stack>
        )}
      </SessionQueries>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontsError] = useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_700Bold });
  if (!fontsLoaded && !fontsError) return null;
  return (
    <AppThemeProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </AppThemeProvider>
  );
}
