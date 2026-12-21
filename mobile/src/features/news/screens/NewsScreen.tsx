import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverEmpty, DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { ArticleImage } from '../components/ArticleImage';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { newsService } from '../services/newsService';

export function NewsScreen() {
  const { width, fontScale } = useWindowDimensions();
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const load = useCallback((signal: AbortSignal) => newsService.list(page, signal, keyword), [page, keyword]);
  const { resource, retry, refreshing } = useApiResource(['news', page, keyword], load);
  function search() {
    setPage(0);
    setKeyword(draft.trim());
  }
  return (
    <DriverScreen fixedHeader tabScreen title="Cẩm nang xe điện" description="Tin tức và kinh nghiệm sạc xe"
      refreshControl={<RefreshControl refreshing={refreshing && resource.status === 'ready'} onRefresh={retry} />}>
      <BaseInput label="Tìm bài viết" placeholder="Tìm bài viết, mẹo pin, trạm sạc" hideLabel icon="search-outline"
        value={draft} onChangeText={setDraft} returnKeyType="search" onSubmitEditing={search} maxLength={200} />
      <BaseButton label="Tìm bài viết" icon="search-outline" variant="soft" size="sm" onPress={search} />
      {resource.status === 'ready' ? <>
        {resource.data.content.length ? <ThemedText type="sectionTitle">{keyword ? 'Kết quả tìm kiếm' : 'Bài viết mới nhất'}</ThemedText>
          : <DriverEmpty icon="newspaper-outline" message={DRIVER_COPY.emptyNews} />}
        {resource.data.content.map((article, index) => {
          const featured = (page === 0 && index === 0 && !keyword) || width < 350 || fontScale >= 1.3;
          return <DriverCard key={article.id} density="compact" variant="outlined">
            <View style={featured ? styles.featured : styles.article}>
              <ArticleImage uri={article.thumbnail_url} label={article.title}
                style={featured ? styles.cover : styles.thumbnail} />
              <View style={featured ? styles.featured : styles.copy}>
                <ThemedText type={featured ? 'sectionTitle' : 'cardTitle'}>
                  {article.title}
                </ThemedText>
                {!!article.summary && <ThemedText type="body" numberOfLines={3} style={{ color: colors.icon }}>{article.summary}</ThemedText>}
                <ThemedText type="caption" style={{ color: colors.textSecondary }}>{new Date(article.published_at).toLocaleDateString('vi-VN')}</ThemedText>
              </View>
            </View>
            <BaseButton label="Đọc chi tiết" trailingIcon="arrow-forward" variant="ghost" size="sm"
              onPress={() => router.push({ pathname: '/news/[slug]', params: { slug: article.slug } })} />
          </DriverCard>;
        })}
        <DriverPagination page={page} totalPages={resource.data.total_pages} onChange={setPage} />
      </> : <DriverResults status={resource.status} retry={retry} />}
    </DriverScreen>
  );
}
const styles = StyleSheet.create({
  featured: { gap: spacing.sm },
  cover: { width: '100%', aspectRatio: 1.9, borderRadius: radius.card },
  article: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  thumbnail: { width: 76, aspectRatio: 1, borderRadius: radius.control },
  copy: { flex: 1, gap: spacing.xs },
});
