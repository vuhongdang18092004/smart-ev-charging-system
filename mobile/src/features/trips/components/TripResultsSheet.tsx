import BottomSheet from '@gorhom/bottom-sheet';
import type { ReactNode } from 'react';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

const snapPoints = ['35%', '60%'];
export type SheetPosition = 'closed' | 'collapsed' | 'expanded';

export function TripResultsSheet({ position, onSettled, children }: {
  position: SheetPosition;
  onSettled: (position: SheetPosition, top: number) => void;
  children: ReactNode;
}) {
  const colors = Colors[useColorScheme()];
  return <BottomSheet
    index={position === 'closed' ? -1 : position === 'collapsed' ? 0 : 1}
    snapPoints={snapPoints}
    enableDynamicSizing={false}
    enablePanDownToClose
    enableOverDrag={false}
    backgroundStyle={{ backgroundColor: colors.background, borderRadius: 22 }}
    handleIndicatorStyle={{ backgroundColor: colors.icon, width: 42 }}
    onChange={(index, top) => onSettled(index < 0 ? 'closed' : index === 0 ? 'collapsed' : 'expanded', top)}>
    {children}
  </BottomSheet>;
}
