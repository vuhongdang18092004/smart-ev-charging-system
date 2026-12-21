import { useState } from 'react';
import { View, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { PreviewImage } from '@/src/components/base/PreviewImage';

export function ArticleImage({ uri, label, style }: { uri?: string; label: string; style: ViewStyle }) {
  const colors = Colors[useColorScheme()];
  const [failed, setFailed] = useState<string>();
  if (!uri?.trim() || failed === uri) {
    return <View accessible accessibilityLabel="Không có ảnh bài viết"
      style={[style, { backgroundColor: colors.subtle, alignItems: 'center', justifyContent: 'center' }]}>
      <Ionicons name="newspaper-outline" color={colors.icon} size={28} />
    </View>;
  }
  return <PreviewImage uri={uri} label={label} style={style} onThumbnailError={() => setFailed(uri)} />;
}
