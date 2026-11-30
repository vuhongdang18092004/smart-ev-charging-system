import { useCallback } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Alert, Share, StyleSheet } from 'react-native';
import { BaseButton } from '@/src/components/base/BaseButton';
import { PreviewImage } from '@/src/components/base/PreviewImage';
import { radius } from '@/src/constants/theme';
import { ThemedText } from '@/components/themed-text';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverScreen } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { useApiResource } from '@/src/hooks/useApiResource';
import { newsService } from '../services/newsService';

export function NewsArticleScreen() {
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  if (typeof slug !== 'string' || !/^[a-z0-9-]{1,280}$/.test(slug)) {
    return <DriverScreen insetTop={false} title={DRIVER_COPY.article}><ThemedText>{DRIVER_COPY.invalidLink}</ThemedText></DriverScreen>;
  }
  return <NewsArticle slug={slug} />;
}

function NewsArticle({ slug }: { slug: string }) {
  const load = useCallback((signal: AbortSignal) => newsService.detail(slug, signal), [slug]);
  const { resource, retry } = useApiResource(['news-article', slug], load);
  if (resource.status !== 'ready') {
    return <DriverScreen insetTop={false} title={DRIVER_COPY.article}><DriverResults status={resource.status} retry={retry} /></DriverScreen>;
  }
  const article = resource.data;
  return (
    <DriverScreen insetTop={false} title={article.title} description={article.summary}>
      {article.thumbnail_url && <PreviewImage uri={article.thumbnail_url} label={article.title} style={styles.cover} />}
      <ThemedText>{new Date(article.published_at).toLocaleDateString('vi-VN')}</ThemedText>
            <ThemedText style={styles.body}>{article.content}</ThemedText>
      <BaseButton label="Chia sẻ bài viết" icon="share-social-outline" secondary
        onPress={() => void Share.share({ message: [article.title, article.summary].filter(Boolean).join('\n\n') }).catch(() => Alert.alert('Không thể chia sẻ bài viết.'))} />
    </DriverScreen>
  );
}

const styles = StyleSheet.create({ cover: { width: '100%', aspectRatio: 1.8, borderRadius: radius.card }, body: { fontSize: 16, lineHeight: 26 } });
