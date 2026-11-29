import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { sizing, spacing } from '@/src/constants/theme';
import { ThemedView } from '@/components/themed-view';

export function KeyboardAwareScreen({ children, insetTop = true }: { children: ReactNode; insetTop?: boolean }) {
  return (
    <ThemedView style={styles.flex}>
      <SafeAreaView edges={insetTop ? ['top', 'left', 'right', 'bottom'] : ['left', 'right', 'bottom']} style={styles.flex}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <View style={styles.content}>{children}</View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingVertical: spacing.xxl },
  content: { width: '100%', alignSelf: 'center', maxWidth: sizing.contentMax, gap: spacing.lg },
});
