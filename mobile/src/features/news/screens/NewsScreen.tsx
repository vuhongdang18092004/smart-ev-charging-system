import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { PreviewImage } from '@/src/components/base/PreviewImage';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { newsService } from '../services/newsService';

export function NewsScreen() {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const [page, setPage] = useState(0);
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const load = useCallback((signal: AbortSignal) => newsService.list(page, signal, keyword), [page, keyword]);
  const { resource, retry } = useApiResource(['news', page, keyword], load);
  function search() {
    setPage(0);
    setKeyword(draft.trim());
  }
  return (
    <DriverScreen fixedHeader tabScreen title="Cẩm nang & Tin tức EV" description="Kinh nghiệm sạc, công nghệ xe điện và hành trình xanh tại Việt Nam">
      <BaseInput label="Tìm bài viết" placeholder="Tìm bài viết, mẹo pin, trạm sạc" hideLabel icon="search-outline"
        value={draft} onChangeText={setDraft} returnKeyType="search" onSubmitEditing={search} maxLength={200} />
      <BaseButton label="Tìm bài viết" icon="search-outline" secondary onPress={search} />
      {resource.status === 'ready' ? <>
        {resource.data.content.length ? <ThemedText type="subtitle">Bài viết mới nhất</ThemedText>
          : <ThemedText>{DRIVER_COPY.emptyNews}</ThemedText>}
        {resource.data.content.map((article, index) => {
          const featured = page === 0 && index === 0 && !keyword;
          return <DriverCard key={article.id}>
            <View style={featured ? styles.featured : styles.article}>
              {article.thumbnail_url && <PreviewImage uri={article.thumbnail_url} label={article.title}
                style={featured ? styles.cover : styles.thumbnail} />}
              <View style={featured ? styles.featured : styles.copy}>
                <ThemedText type={featured ? 'subtitle' : 'defaultSemiBold'} numberOfLines={featured ? 4 : 2}>
                  {article.title}
                </ThemedText>
                {!!article.summary && <ThemedText numberOfLines={featured ? 3 : 2} style={{ color: colors.icon }}>{article.summary}</ThemedText>}
                <ThemedText style={{ color: colors.icon }}>{new Date(article.published_at).toLocaleDateString('vi-VN')}</ThemedText>
              </View>
            </View>
            <BaseButton label="Đọc chi tiết" icon="arrow-forward" secondary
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
