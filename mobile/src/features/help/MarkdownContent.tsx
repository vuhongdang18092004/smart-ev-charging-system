import { Linking, StyleSheet, Text, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { spacing } from '@/src/constants/theme';
import { markdownBlocks } from './helpMarkdown';

function Inline({ value }: { value: string }) {
  const colors = Colors[useColorScheme()];
  const parts = value.split(/(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`|\[[^\]]+\]\([^)]+\))/g);
  return <>{parts.map((part, index) => {
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__')))
      return <Text key={index} style={{ fontFamily: 'Inter_700Bold' }}>{part.slice(2, -2)}</Text>;
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_')))
      return <Text key={index} style={{ fontStyle: 'italic' }}>{part.slice(1, -1)}</Text>;
    if (part.startsWith('`') && part.endsWith('`'))
      return <Text key={index} style={{ fontFamily: 'monospace', backgroundColor: colors.subtle }}>{part.slice(1, -1)}</Text>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const safe = /^https?:\/\//i.test(link[2]);
      return <Text key={index} accessibilityRole={safe ? 'link' : undefined}
        style={safe ? { color: colors.tint, textDecorationLine: 'underline' } : undefined}
        onPress={safe ? () => { void Linking.openURL(link[2]).catch(() => undefined); } : undefined}>{link[1]}</Text>;
    }
    return <Text key={index}>{part}</Text>;
  })}</>;
}

export function MarkdownContent({ source }: { source: string }) {
  const colors = Colors[useColorScheme()];
  return <View style={styles.content}>{markdownBlocks(source).map((block, index) => {
    if (block.kind === 'heading') return <ThemedText key={index} accessibilityRole="header"
      type={block.level === 1 ? 'title' : 'sectionTitle'}><Inline value={block.text} /></ThemedText>;
    if (block.kind === 'item') return <View key={index} style={styles.item}>
      <ThemedText style={styles.marker}>{block.marker}</ThemedText>
      <ThemedText style={styles.body}><Inline value={block.text} /></ThemedText>
    </View>;
    if (block.kind === 'quote') return <View key={index} style={[styles.quote, { borderColor: colors.tint, backgroundColor: colors.subtle }]}>
      <ThemedText style={{ fontStyle: 'italic', lineHeight: 24 }}><Inline value={block.text} /></ThemedText>
    </View>;
    return <ThemedText key={index} style={{ lineHeight: 24 }}><Inline value={block.text} /></ThemedText>;
  })}</View>;
}
const styles = StyleSheet.create({
  content: { gap: spacing.md },
  item: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  marker: { minWidth: 22, lineHeight: 24 },
  body: { flex: 1, lineHeight: 24 },
  quote: { borderLeftWidth: 3, padding: spacing.md },
});
