import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverEmpty } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { articleContent, helpCategories, helpData, searchHelp, type HelpArticle, type HelpCategory } from './helpData';
import { MarkdownContent } from './MarkdownContent';

function ArticleCard({ article }: { article: HelpArticle }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  return <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/help/article/[id]', params: { id: article.id } })}>
    <DriverCard variant="outlined" density="compact">
      <View style={styles.row}>
        <View style={styles.grow}>
          <ThemedText type="cardTitle">{article.title}</ThemedText>
          <ThemedText style={{ color: colors.textSecondary }}>{article.description}</ThemedText>
        </View>
        <Ionicons name="chevron-forward" color={colors.tint} size={18} />
      </View>
    </DriverCard>
  </Pressable>;
}

function ArticleList({ articles }: { articles: HelpArticle[] }) {
  return <View style={styles.stack}>{articles.map(article => <ArticleCard key={article.id} article={article} />)}</View>;
}

export function HelpHomeScreen() {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const [query, setQuery] = useState('');
  const searching = !!query.trim();
  const results = searchHelp(helpData.articles, query);
  return <DriverScreen title="Trung tâm trợ giúp" description="Hướng dẫn sử dụng ChargeOps dành cho tài xế">
    <BaseInput label="Tìm bài hướng dẫn" hideLabel icon="search-outline" placeholder="Tìm bài hướng dẫn"
      value={query} onChangeText={setQuery} returnKeyType="search"
      trailingAction={query ? <Pressable accessibilityRole="button" accessibilityLabel="Xóa từ khóa"
        style={styles.clear} onPress={() => setQuery('')}><Ionicons name="close-circle" size={20} color={colors.icon} /></Pressable> : undefined} />
    {!searching && <>
      <ThemedText type="sectionTitle">Danh mục</ThemedText>
      <View style={styles.grid}>{helpCategories.map(category => {
        const count = helpData.articles.filter(article => article.category === category.id).length;
        return <Pressable key={category.id} accessibilityRole="button" style={styles.category}
          onPress={() => router.push({ pathname: '/help/category/[category]', params: { category: category.id } })}>
          <DriverCard variant="soft" density="compact" style={styles.categoryCard}>
            <Ionicons name={category.icon} size={26} color={colors.tint} />
            <ThemedText type="cardTitle">{category.title}</ThemedText>
            <ThemedText type="caption" style={{ color: colors.textSecondary }}>{count} bài viết</ThemedText>
          </DriverCard>
        </Pressable>;
      })}</View>
    </>}
    <ThemedText type="sectionTitle">{searching ? 'Kết quả tìm kiếm' : 'Tất cả bài hướng dẫn'}</ThemedText>
    {helpData.hasErrors && <ThemedText accessibilityRole="alert">Một số tài liệu không đọc được.</ThemedText>}
    {results.length ? <ArticleList articles={results} /> : <DriverEmpty icon="search-outline"
      title={searching ? 'Không tìm thấy bài viết' : 'Chưa có bài hướng dẫn'}
      description={searching ? 'Hãy thử từ khóa khác.' : undefined} />}
  </DriverScreen>;
}

export function HelpCategoryScreen() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  const current = helpCategories.find(item => item.id === category);
  const articles = helpData.articles.filter(item => item.category === category);
  return <DriverScreen title={current?.title ?? 'Danh mục'}>
    {current && articles.length ? <ArticleList articles={articles} />
      : <DriverEmpty icon="document-outline" title="Chưa có bài hướng dẫn" />}
  </DriverScreen>;
}

export function HelpArticleScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const article = helpData.articles.find(item => item.id === id);
  const content = id ? articleContent(id) : undefined;
  return <DriverScreen>
    {article && content?.trim() ? <MarkdownContent source={content} />
      : <DriverEmpty icon="alert-circle-outline" title={article ? 'Không đọc được nội dung' : 'Không tìm thấy bài viết'} />}
  </DriverScreen>;
}

export function ContextHelp({ category }: { category: HelpCategory }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const title = helpCategories.find(item => item.id === category)?.title ?? '';
  return <Pressable accessibilityRole="button" accessibilityLabel={'Trợ giúp · ' + title}
    onPress={() => router.push({ pathname: '/help/category/[category]', params: { category } })}
    style={({ pressed }) => [styles.help, { backgroundColor: pressed ? colors.pressedSurface : colors.subtle }]}>
    <Ionicons name="help-circle-outline" size={20} color={colors.tint} />
    <ThemedText type="label" style={{ color: colors.tint }}>Trợ giúp</ThemedText>
  </Pressable>;
}

const styles = StyleSheet.create({
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1, gap: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  category: { flexGrow: 1, flexBasis: '44%', minWidth: 125 },
  categoryCard: { flex: 1 },
  clear: { minWidth: sizing.touch, minHeight: sizing.touch, alignItems: 'center', justifyContent: 'center' },
  help: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    minHeight: sizing.touch, paddingHorizontal: spacing.md, borderRadius: radius.control },
});
