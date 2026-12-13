import { useEffect, useRef, type ComponentProps, type Ref } from 'react';
import { ActivityIndicator, Button, PixelRatio, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Logger, MapView, type MapViewRef, type PointAnnotationRef } from '@vietmap/vietmap-gl-react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { vietmapStyleUrl } from '../config/vietmap';

Logger.setLogCallback(({ message }) => /https?:|apikey/i.test(message));

export type MapStatus = 'loading' | 'ready' | 'error';

export function VietMapSurface({ children, style, mapRef, status, setStatus, onBounds, ornamentBottom }: {
  children: ComponentProps<typeof MapView>['children'];
  style: StyleProp<ViewStyle>;
  ornamentBottom?: number;
  mapRef?: Ref<MapViewRef>;
  status: MapStatus;
  setStatus: (status: MapStatus) => void;
  onBounds?: (bounds: number[][]) => void;
}) {
  const colors = Colors[useColorScheme()];
  // VietMap 3 Android truncates density before multiplying logo margins only.
  const density = PixelRatio.get();
  const logoScale = Platform.OS === 'android' ? density / Math.max(1, Math.floor(density)) : 1;
  useEffect(() => {
    if (!vietmapStyleUrl || status !== 'loading') return;
    const timeout = setTimeout(() => setStatus('error'), 20000);
    return () => clearTimeout(timeout);
  }, [status, setStatus]);

  return <View style={[style, styles.center]}>
    {!vietmapStyleUrl ? <Text style={{ color: colors.text }}>Chưa cấu hình khóa bản đồ VietMap.</Text>
      : status === 'error' ? <>
        <Text accessibilityRole="alert" style={{ color: colors.text }}>Không tải được bản đồ VietMap.</Text>
        <Button title="Thử lại" onPress={() => setStatus('loading')} />
      </> : <>
        <MapView ref={mapRef} style={StyleSheet.absoluteFill} mapStyle={vietmapStyleUrl}
          logoPosition={ornamentBottom == null ? undefined : { left: 8, bottom: Math.ceil(ornamentBottom * logoScale) }}
          attributionPosition={ornamentBottom == null ? undefined : { right: 8, bottom: Math.ceil(ornamentBottom) }}
          attributionEnabled logoEnabled zoomEnabled scrollEnabled regionDidChangeDebounceTime={0}
          onDidFinishLoadingMap={() => setStatus('ready')}
          onDidFailLoadingMap={() => setStatus('error')}
          onRegionDidChange={onBounds ? ({ properties }) => {
            if (status === 'ready') onBounds(properties.visibleBounds);
          } : undefined}>
          {children}
        </MapView>
        {status === 'loading' && <ActivityIndicator pointerEvents="none" color={colors.tint} />}
      </>}
  </View>;
}

// Android snapshots the annotation child. Refresh only when its appearance changes.
export function useAnnotationBitmap(appearance: string) {
  const annotation = useRef<PointAnnotationRef>(null);
  const previous = useRef(appearance);
  useEffect(() => {
    if (previous.current === appearance) return;
    const frame = requestAnimationFrame(() => {
      annotation.current?.refresh();
      previous.current = appearance;
    });
    return () => cancelAnimationFrame(frame);
  }, [appearance]);
  return annotation;
}

const styles = StyleSheet.create({ center: { alignItems: 'center', justifyContent: 'center' } });
