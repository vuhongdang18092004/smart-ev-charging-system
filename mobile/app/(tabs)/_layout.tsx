import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';

import { HapticTab } from '@/components/haptic-tab';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { DRIVER_COPY } from '@/src/constants/driverCopy';

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.tint,
        tabBarInactiveTintColor: colors.icon,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.outline },
        headerShown: false,
        tabBarButton: HapticTab,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: AUTH_COPY.home,
          tabBarIcon: ({ color }) => <Ionicons size={24} name="home-outline" color={typeof color === 'string' ? color : colors.icon} />,
        }}
      />
      <Tabs.Screen
        name="stations"
        options={{
          title: DRIVER_COPY.stations,
          tabBarIcon: ({ color }) => <Ionicons size={24} name="flash-outline" color={typeof color === 'string' ? color : colors.icon} />,
        }}
      />
      <Tabs.Screen name="ai-chat" options={{
        title: 'AI Support',
        tabBarIcon: ({ color }) => <Ionicons name="sparkles-outline" size={24} color={typeof color === 'string' ? color : colors.icon} />,
      }} />
      <Tabs.Screen name="news" options={{
        title: 'Blog',
        tabBarIcon: ({ color }) => <Ionicons name="newspaper-outline" size={24} color={typeof color === 'string' ? color : colors.icon} />,
      }} />
      <Tabs.Screen name="profile" options={{
        title: AUTH_COPY.profile,
        tabBarIcon: ({ color }) => <Ionicons name="person-circle-outline" size={24} color={typeof color === 'string' ? color : colors.icon} />,
      }} />
    </Tabs>
  );
}
