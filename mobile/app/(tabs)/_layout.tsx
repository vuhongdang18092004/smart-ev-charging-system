import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HapticTab } from '@/components/haptic-tab';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { STATION_CHAT_COPY } from '@/src/features/station-chat/constants/stationChatCopy';

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const isAndroid = Platform.OS === 'android';

  const tabs = (
    <Tabs
      safeAreaInsets={isAndroid ? { bottom: 0 } : undefined}
      screenOptions={{
        tabBarActiveTintColor: colors.tint,
        tabBarInactiveTintColor: colors.tabIconDefault,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.outline,
          borderTopWidth: 1,
          paddingTop: 4,
          ...(isAndroid ? { minHeight: 56, paddingBottom: 4 } : {}),
        },
        tabBarHideOnKeyboard: isAndroid,
        tabBarLabelStyle: {
          fontFamily: 'Inter_600SemiBold',
          fontSize: 11,
        },
        headerShown: false,
        tabBarButton: HapticTab,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: AUTH_COPY.home,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons size={22} name={focused ? 'home' : 'home-outline'} color={typeof color === 'string' ? color : colors.icon} />
          ),
        }}
      />
      <Tabs.Screen
        name="stations"
        options={{
          title: DRIVER_COPY.stations,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons size={22} name={focused ? 'flash' : 'flash-outline'} color={typeof color === 'string' ? color : colors.icon} />
          ),
        }}
      />
      <Tabs.Screen
        name="ai"
        options={{
          title: STATION_CHAT_COPY.tab,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'} size={22} color={typeof color === 'string' ? color : colors.icon} />
          ),
        }}
      />
      <Tabs.Screen
        name="news"
        options={{
          title: 'Blog',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'newspaper' : 'newspaper-outline'} size={22} color={typeof color === 'string' ? color : colors.icon} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: AUTH_COPY.profile,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person-circle' : 'person-circle-outline'} size={22} color={typeof color === 'string' ? color : colors.icon} />
          ),
        }}
      />
    </Tabs>
  );

  if (!isAndroid) return tabs;

  // The native container owns the system navigation inset on Android.
  return (
    <SafeAreaView edges={['bottom']} style={[styles.container, { backgroundColor: colors.surface }]}>
      {tabs}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ container: { flex: 1 } });
