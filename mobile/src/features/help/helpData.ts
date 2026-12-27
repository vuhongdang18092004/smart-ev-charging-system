import { z } from 'zod';
import { helpArticleText, helpIndexText } from './helpBundle.generated';

export const helpCategories = [
  { id: 'trip-planning', title: 'Gợi ý hành trình', icon: 'navigate-outline' },
  { id: 'payment', title: 'Thanh toán', icon: 'card-outline' },
  { id: 'favorite-stations', title: 'Trạm yêu thích', icon: 'heart-outline' },
  { id: 'saved-trips', title: 'Hành trình đã lưu', icon: 'trail-sign-outline' },
] as const;
export type HelpCategory = typeof helpCategories[number]['id'];

const articleSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(1),
  category: z.enum(['trip-planning', 'payment', 'favorite-stations', 'saved-trips']),
  description: z.string().trim().min(1),
  keywords: z.array(z.string()),
  path: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+\.md$/),
  relatedScreens: z.array(z.string()),
});
export type HelpArticle = z.infer<typeof articleSchema>;

export function readHelpData(index: string, contents: Record<string, string>) {
  try {
    const raw: unknown = JSON.parse(index);
    const parsed = z.object({ articles: z.array(z.unknown()) }).safeParse(raw);
    if (!parsed.success) return { articles: [] as HelpArticle[], hasErrors: true };
    const entries = parsed.data.articles.map(item => articleSchema.safeParse(item));
    const counts = new Map<string, number>();
    for (const entry of entries) if (entry.success) counts.set(entry.data.id, (counts.get(entry.data.id) ?? 0) + 1);
    const articles = entries.flatMap(entry => entry.success && counts.get(entry.data.id) === 1
      && Object.hasOwn(contents, entry.data.path) && typeof contents[entry.data.path] === 'string'
      && contents[entry.data.path].trim() ? [entry.data] : []);
    return { articles, hasErrors: articles.length !== entries.length };
  } catch { return { articles: [] as HelpArticle[], hasErrors: true }; }
}

export const helpData = readHelpData(helpIndexText, helpArticleText);
export function articleContent(id: string) {
  const article = helpData.articles.find(item => item.id === id);
  return article ? helpArticleText[article.path] : undefined;
}

export function normalizeHelpSearch(value: string) {
  return value.toLocaleLowerCase('vi-VN').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
}
export function searchHelp(articles: HelpArticle[], query: string) {
  const words = normalizeHelpSearch(query).split(/\s+/).filter(Boolean);
  return articles.filter(article => {
    const category = helpCategories.find(item => item.id === article.category)?.title ?? '';
    const haystack = normalizeHelpSearch([article.title, article.description, ...article.keywords, category].join(' '));
    return words.every(word => haystack.includes(word));
  });
}
