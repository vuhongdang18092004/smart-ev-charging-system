import { Link } from 'expo-router';
import { StyleSheet } from 'react-native';
import { spacing } from '@/src/constants/theme';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

export default function ModalScreen() {
  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">ChargeOps</ThemedText>
      <Link href="/" dismissTo style={styles.link}>
        <ThemedText type="link">Về Trang chủ</ThemedText>
      </Link>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  link: {
    marginTop: spacing.md,
    minHeight: 48,
    paddingVertical: 15,
  },
});
