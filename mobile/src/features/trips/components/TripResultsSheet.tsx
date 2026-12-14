import BottomSheet from '@gorhom/bottom-sheet';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { createDevLogger } from '@/src/lib/logging/devLogger';

const log = createDevLogger('TripSheet');
const snapPoints = ['50%', '60%'];
const handleHeight = 24;
export type SheetPosition = 'closed' | 'collapsed' | 'expanded';

export function TripResultsSheet({ position, onSettled, children, containerHeight, visibleHeight }: {
  position: SheetPosition;
  containerHeight: number;
  visibleHeight: number;
  onSettled: (position: SheetPosition, top: number) => void;
  children: ReactNode;
}) {
  const colors = Colors[useColorScheme()];
  const sheet = useRef<BottomSheet>(null);
  const requested = useRef<SheetPosition>('closed');
  const confirmed = useRef<SheetPosition>('closed');
  const target = position === 'closed' ? -1 : position === 'collapsed' ? 0 : 1;

  useLayoutEffect(() => {
    if (!containerHeight || requested.current === position) return;
    requested.current = position;
    if (target < 0) {
      log.debug('close requested');
      sheet.current?.close();
    } else {
      sheet.current?.snapToIndex(target);
    }
  }, [containerHeight, position, target]);

  function settle(index: number, top: number) {
    const actual = index < 0 ? 'closed' : index === 0 ? 'collapsed' : 'expanded';
    // Ignore stale animation callbacks. Only the parent can request another position.
    if (requested.current !== actual) return;
    if (actual === 'closed') {
      if (confirmed.current === 'closed') return;
      log.debug('closed');
    }
    confirmed.current = actual;
    onSettled(actual, top);
  }

  // SafeAreaView already excludes the bottom inset. Gorhom sizes content for
  // its highest snap point, so constrain the panel to the visible portion.
  const expected = Math.round(containerHeight * (position === 'expanded' ? 0.60 : 0.50));
  const height = position === 'closed' ? visibleHeight : Math.min(visibleHeight || expected, expected);
  return <BottomSheet
    ref={sheet}
    index={-1}
    animateOnMount={false}
    snapPoints={snapPoints}
    enableDynamicSizing={false}
    enableContentPanningGesture={false}
    enableHandlePanningGesture={false}
    enablePanDownToClose={false}
    enableOverDrag={false}
    handleStyle={{ height: handleHeight }}
    backgroundStyle={{ backgroundColor: colors.background, borderRadius: 22 }}
    handleIndicatorStyle={{ backgroundColor: colors.icon, width: 42 }}
    onChange={settle}
    onClose={() => settle(-1, containerHeight)}>
    <View style={{ height: Math.max(0, height - handleHeight), overflow: 'hidden' }}>
      {children}
    </View>
  </BottomSheet>;
}
