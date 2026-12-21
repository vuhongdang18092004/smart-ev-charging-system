import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing } from '@/src/constants/theme';

const copy = {
  open: (label: string) => `Mở ảnh ${label}`,
  close: 'Đóng ảnh',
  previous: 'Ảnh trước',
  next: 'Ảnh tiếp theo',
  loading: 'Đang tải ảnh',
  failed: 'Không tải được ảnh.',
};
const maxScale = 4;
const swipeThreshold = 48;

interface PreviewImageItem {
  uri: string;
  label: string;
}

interface PreviewImageProps extends PreviewImageItem {
  onThumbnailError?: () => void;
  style: StyleProp<ViewStyle>;
  gallery?: readonly PreviewImageItem[];
  index?: number;
}

export function PreviewImage({ uri, label, style, gallery, onThumbnailError, index = 0 }: PreviewImageProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable style={[style, styles.clip]} accessibilityRole="imagebutton" accessibilityLabel={copy.open(label)}
        onPress={() => setOpen(true)}>
        <Image source={uri} onError={onThumbnailError} style={StyleSheet.absoluteFill} contentFit="cover" />
      </Pressable>
      {open && <ImageViewer images={gallery ?? [{ uri, label }]} initialIndex={index} onClose={() => setOpen(false)} />}
    </>
  );
}

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

function ImageViewer({ images, initialIndex, onClose }: {
  images: readonly PreviewImageItem[];
  initialIndex: number;
  onClose: () => void;
}) {
  const colors = Colors[useColorScheme()];
  const [index, setIndex] = useState(initialIndex);
  const image = images[index];

  function changeImage(offset: number) {
    setIndex((current) => clamp(current + offset, 0, images.length - 1));
  }

  return (
    <Modal animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.fill}>
        <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} accessibilityViewIsModal>
          <View style={styles.header}>
            <ViewerButton icon="close" label={copy.close} onPress={onClose} />
          </View>
          {image && <ZoomableImage key={index} image={image} onSwipe={changeImage} />}
          {images.length > 1 && <View style={styles.navigation}>
            <ViewerButton icon="chevron-back" label={copy.previous} disabled={index === 0} onPress={() => changeImage(-1)} />
            <ThemedText>{index + 1} / {images.length}</ThemedText>
            <ViewerButton icon="chevron-forward" label={copy.next} disabled={index === images.length - 1}
              onPress={() => changeImage(1)} />
          </View>}
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

function ViewerButton({ icon, label, disabled = false, onPress }: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = Colors[useColorScheme()];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} style={({ pressed }) => [styles.icon, { backgroundColor: colors.subtle },
        (pressed || disabled) && styles.dimmed]}>
      <Ionicons name={icon} size={sizing.icon} color={colors.text} />
    </Pressable>
  );
}

function ZoomableImage({ image, onSwipe }: { image: PreviewImageItem; onSwipe: (offset: number) => void }) {
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const scale = useSharedValue(1);
  const pinchStart = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const viewport = useSharedValue({ width: 0, height: 0 });
  const imageSize = useSharedValue({ width: 0, height: 0 });
  const canSwipe = useSharedValue(false);
  const pinching = useSharedValue(false);

  function move(nextX: number, nextY: number, zoom: number) {
    'worklet';
    const { width, height } = viewport.get();
    const image = imageSize.get();
    const fit = image.width > 0 && image.height > 0 ? Math.min(width / image.width, height / image.height) : 0;
    const limitX = Math.max(0, (image.width * fit * zoom - width) / 2);
    const limitY = Math.max(0, (image.height * fit * zoom - height) / 2);
    x.set(clamp(nextX, -limitX, limitX));
    y.set(clamp(nextY, -limitY, limitY));
  }

  function zoom(next: number) {
    'worklet';
    const value = clamp(next, 1, maxScale);
    scale.set(value);
    move(x.get(), y.get(), value);
  }

  const pinch = Gesture.Pinch().enabled(loadState === 'ready')
    .onStart(() => {
      pinching.set(true);
      canSwipe.set(false);
      pinchStart.set(scale.get());
    })
    .onUpdate((event) => zoom(pinchStart.get() * event.scale))
    .onFinalize(() => { pinching.set(false); });
  const pan = Gesture.Pan().maxPointers(1)
    .onStart(() => {
      canSwipe.set(scale.get() === 1 && !pinching.get());
      startX.set(x.get());
      startY.set(y.get());
    })
    .onUpdate((event) => {
      if (event.numberOfPointers !== 1) canSwipe.set(false);
      else if (scale.get() > 1 && !pinching.get()) {
        move(startX.get() + event.translationX, startY.get() + event.translationY, scale.get());
      }
    })
    .onEnd(({ translationX, translationY, numberOfPointers }, success) => {
      if (success && canSwipe.get() && scale.get() === 1 && numberOfPointers <= 1
          && Math.abs(translationX) > Math.max(swipeThreshold, Math.abs(translationY))) {
        scheduleOnRN(onSwipe, translationX < 0 ? 1 : -1);
      }
    });
  const transform = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
      <View style={styles.viewport} collapsable={false} onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        viewport.set({ width, height });
        move(x.get(), y.get(), scale.get());
      }}>
        <Animated.View style={[StyleSheet.absoluteFill, transform]}>
          <Image source={image.uri} style={styles.fill} contentFit="contain" accessible accessibilityLabel={image.label}
            onLoad={({ source }) => {
              imageSize.set({ width: source.width, height: source.height });
              setLoadState('ready');
            }}
            onError={() => setLoadState('error')} />
        </Animated.View>
        {loadState === 'loading' && <ActivityIndicator accessibilityLabel={copy.loading} />}
        {loadState === 'error' && <ThemedText accessibilityRole="alert">{copy.failed}</ThemedText>}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clip: { overflow: 'hidden' },
  header: { alignItems: 'flex-end', padding: spacing.sm },
  viewport: { flex: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  navigation: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: spacing.sm, gap: spacing.lg },
  icon: { height: sizing.touch, width: sizing.touch, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
});
