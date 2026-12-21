import { StyleSheet, Text, type TextProps } from 'react-native';

import { textStyles, typography, type TextVariant } from '@/src/constants/theme';
import { useThemeColor } from '@/hooks/use-theme-color';

export type ThemedTextProps = TextProps & {
  lightColor?: string;
  darkColor?: string;
  type?: 'default' | 'title' | 'defaultSemiBold' | 'subtitle' | 'link' | TextVariant;
};

export function ThemedText({
  style,
  lightColor,
  darkColor,
  type = 'default',
  ...rest
}: ThemedTextProps) {
  const color = useThemeColor({ light: lightColor, dark: darkColor }, 'text');

  const linkColor = useThemeColor({}, 'tint');

  return (
    <Text
      style={[
        { color, fontFamily: type === 'title' || type === 'subtitle' ? 'Inter_700Bold' :
          type === 'defaultSemiBold' ? 'Inter_600SemiBold' : 'Inter_400Regular' },
        type === 'default' ? styles.default : undefined,
        type === 'title' ? styles.title : undefined,
        type === 'defaultSemiBold' ? styles.defaultSemiBold : undefined,
        type === 'subtitle' ? styles.subtitle : undefined,
        type === 'link' ? [styles.link, { color: linkColor }] : undefined,
        Object.hasOwn(textStyles, type) && textStyles[type as TextVariant],
        style,
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  default: {
    fontSize: typography.body,
    lineHeight: 24,
  },
  defaultSemiBold: {
    fontSize: typography.body,
    lineHeight: 24,
  },
  title: {
    fontSize: typography.title,
    lineHeight: 32,
  },
  subtitle: {
    fontSize: typography.subtitle,
  },
  link: {
    lineHeight: 30,
    fontSize: typography.body,

  },
});
