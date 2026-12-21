import { useEffect, useRef, type ComponentProps, type Ref } from 'react';
import { ActivityIndicator, PixelRatio, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Logger, MapView, type MapViewRef, type PointAnnotationRef } from '@vietmap/vietmap-gl-react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { DriverEmpty } from '@/src/components/base/DriverResults';
import { BaseButton } from '@/src/components/base/BaseButton';
import { sizing, spacing } from '@/src/constants/theme';
import { handleMapLog } from '../utils/mapDiagnostics';
import { vietmapStyleUrl } from '../config/vietmap';

Logger.setLogCallback(handleMapLog);
const LOAD_TIMEOUT_MS = 20000;

export type MapStatus = 'loading' | 'ready' | 'error';

export function VietMapSurface({ children, style, mapRef, status, setStatus, onRegionStart, onBounds, ornamentBottom }: {
  children: ComponentProps<typeof MapView>['children'];
  style: StyleProp<ViewStyle>;
  ornamentBottom?: number;
  mapRef?: Ref<MapViewRef>;
  status: MapStatus;
  setStatus: (status: MapStatus) => void;
  onRegionStart?: () => void;
  onBounds?: (bounds: number[][]) => void;
}) {
  const colors = Colors[useColorScheme()];
  // VietMap 3 Android truncates density before multiplying logo margins only.
  const density = PixelRatio.get();
  const logoScale = Platform.OS === 'android' ? density / Math.max(1, Math.floor(density)) : 1;
  const started = useRef(0);
  const attempt = useRef(0);
  const mounted = !!vietmapStyleUrl && status !== 'error';
  const screen = onBounds ? 'discovery' : ornamentBottom != null ? 'trip' : 'station-map';

  useEffect(() => {
    if (!__DEV__) return;
    if (!mounted) {
      if (!vietmapStyleUrl) console.warn('[VietMap] initialization blocked', { screen, tileKeyConfigured: false });
      return;
    }
    const current = ++attempt.current;
    started.current = Date.now();
    console.info('[VietMap] MapView mounted', { screen, attempt: current, tileKeyConfigured: true });
    return () => console.info('[VietMap] MapView unmounted', { screen, attempt: current });
  }, [mounted, screen]);

  useEffect(() => {
    if (!vietmapStyleUrl || status !== 'loading') return;
    const timeout = setTimeout(() => {
      if (__DEV__) console.warn('[VietMap] loading timeout', {
        screen, attempt: attempt.current, durationMs: Date.now() - started.current,
      });
      setStatus('error');
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [status, setStatus, screen]);

  function trace(event: string) {
    if (__DEV__) console.info('[VietMap] ' + event, {
      screen, attempt: attempt.current, durationMs: Date.now() - started.current,
    });
  }

  return <View style={[style, styles.center]} onLayout={__DEV__ ? ({ nativeEvent: { layout } }) => {
    console.info('[VietMap] surface layout', { screen, width: layout.width, height: layout.height });
  } : undefined}>
    {!mounted ? <View style={[styles.notice, onBounds && styles.clearControls]} accessibilityRole="alert">
      <DriverEmpty icon="map-outline" title={!vietmapStyleUrl
        ? 'Chưa cấu hình khóa bản đồ VietMap.' : 'Không tải được bản đồ VietMap.'}
        action={vietmapStyleUrl ? <BaseButton label="Thử lại" icon="refresh-outline" variant="primary" size="sm"
          onPress={() => { trace('retry requested'); setStatus('loading'); }} /> : undefined} />
    </View> : <>
      <MapView ref={mapRef} style={StyleSheet.absoluteFill} mapStyle={vietmapStyleUrl}
        logoPosition={ornamentBottom == null ? undefined : { left: 8, bottom: Math.ceil(ornamentBottom * logoScale) }}
        attributionPosition={ornamentBottom == null ? undefined : { right: 8, bottom: Math.ceil(ornamentBottom) }}
        attributionEnabled logoEnabled zoomEnabled scrollEnabled regionDidChangeDebounceTime={0}
        onWillStartLoadingMap={__DEV__ ? () => trace('loading started') : undefined}
        onDidFinishLoadingStyle={__DEV__ ? () => trace('style loaded') : undefined}
        onDidFinishLoadingMap={() => { trace('map loaded'); setStatus('ready'); }}
        onDidFailLoadingMap={() => { trace('native loading failed'); setStatus('error'); }}
        onRegionWillChange={status === 'ready' ? onRegionStart : undefined}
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
export function useAnnotationBitmap(appearance: string, onRefresh?: () => void) {
  const annotation = useRef<PointAnnotationRef>(null);
  const previous = useRef(appearance);
  useEffect(() => {
    if (previous.current === appearance) return;
    const frame = requestAnimationFrame(() => {
      if (annotation.current) {
        annotation.current.refresh();
        onRefresh?.();
      }
      previous.current = appearance;
    });
    return () => cancelAnimationFrame(frame);
  }, [appearance, onRefresh]);
  return annotation;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  notice: { maxWidth: 400, width: '100%', paddingHorizontal: spacing.lg },
  clearControls: { paddingRight: sizing.touch + spacing.lg + spacing.sm },
});
