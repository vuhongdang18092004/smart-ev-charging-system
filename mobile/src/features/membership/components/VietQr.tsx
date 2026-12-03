import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { create } from 'qrcode';
import { qrBytes } from '../payment-state';
import { ThemedText } from '@/components/themed-text';

const quiet = 4;

export function VietQr({ payload }: { payload: string }) {
  const { width } = useWindowDimensions();
  const matrix = useMemo(() => {
    try {
      const { modules } = create([{ data: qrBytes(payload), mode: 'byte' }], { errorCorrectionLevel: 'M' });
      const runs: { row: number; column: number; length: number }[] = [];
      for (let row = 0; row < modules.size; row++) {
        for (let start = 0; start < modules.size;) {
          if (!modules.get(row, start)) { start++; continue; }
          let end = start + 1;
          while (end < modules.size && modules.get(row, end)) end++;
          runs.push({ row, column: start, length: end - start });
          start = end;
        }
      }
      return { size: modules.size, runs };
    } catch { return undefined; }
  }, [payload]);
  if (!matrix) return <ThemedText>Không thể hiển thị VietQR. Hãy dùng trang thanh toán PayOS.</ThemedText>;
  const pixel = Math.max(1, Math.floor(Math.min(width - 88, 272) / (matrix.size + 2 * quiet)));
  const size = pixel * (matrix.size + 2 * quiet);
  return <View accessible accessibilityRole="image" accessibilityLabel="Mã VietQR thanh toán"
    style={[styles.background, { width: size, height: size }]}>
    {matrix.runs.map(({ row, column, length }) => <View key={`${row}-${column}`} style={[styles.ink, {
      top: (row + quiet) * pixel, left: (column + quiet) * pixel, width: length * pixel, height: pixel,
    }]} />)}
  </View>;
}

const styles = StyleSheet.create({
  background: { backgroundColor: '#fff', alignSelf: 'center' },
  ink: { position: 'absolute', backgroundColor: '#000' },
});
