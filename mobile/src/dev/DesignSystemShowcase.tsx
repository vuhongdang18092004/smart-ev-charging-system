import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ThemeContext, type ResolvedColorScheme } from '@/src/providers/ThemeProvider';
import { DriverScreen, DriverCard } from '@/src/components/layout/DriverScreen';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { IconButton } from '@/src/components/base/IconButton';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { MetricTile } from '@/src/components/base/MetricTile';
import { SectionHeader } from '@/src/components/base/SectionHeader';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { spacing, textStyles, type TextVariant } from '@/src/constants/theme';

// Development fixture only. No production route, persistence or data hooks.
export default function DesignSystemShowcase() {
  const [mode, setMode] = useState<ResolvedColorScheme>('light');
  const [selected, setSelected] = useState(true);
  const [clicks, setClicks] = useState(0);
  const press = () => setClicks(n => n + 1);
  const toggle = () => setSelected(value => !value);
  const dark = mode === 'dark';
  return (
    <ThemeContext.Provider value={{ preference: mode, colorScheme: mode,
      setPreference: next => setMode(next === 'dark' ? 'dark' : 'light') }}>
      <DriverScreen fixedHeader title="ChargeOps" description={`Dữ liệu minh họa · ${clicks} lần nhấn`}
        headerRight={<IconButton icon={dark ? 'sunny' : 'moon'} variant="soft" tone="brand"
          accessibilityLabel="Đổi giao diện mẫu" onPress={() => setMode(dark ? 'light' : 'dark')} />}>
        <SectionHeader title="Năng lượng" icon="flash" description="Thông số mẫu"
          action={<IconButton icon="heart" tone="danger" selected={selected} accessibilityLabel="Yêu thích" onPress={toggle} />} />
        <View style={styles.row}>
          <MetricTile label="Dung lượng pin" icon="battery-charging" value="60,48" unit="kWh" tone="energy" />
          <MetricTile label="Tiêu thụ điện" value="15,3" unit="kWh/100 km" tone="battery" />
          <MetricTile label="Công suất sạc AC" value={0} unit="kW" tone="chargingAC" density="compact" />
          <MetricTile label="Công suất sạc DC" value={null} unit="kW" tone="chargingDC" supportingText="Chưa xác định" />
        </View>
        <View style={styles.row}>
          <StatusBadge icon="checkmark-circle" label="Đang mở" tone="success" />
          <StatusBadge label="Bảo trì" tone="warning" compact />
          <StatusBadge label="Không khả dụng" tone="danger" />
          <StatusBadge label="VIP" tone="vip" />
        </View>
        <SectionHeader title="Thao tác" />
        {(['primary','secondary','outline','soft','ghost','destructive','destructiveSoft'] as const).map((variant, i) =>
          <BaseButton key={variant} variant={variant} size={i === 0 ? 'lg' : i % 2 ? 'sm' : 'md'}
            label={variant} icon="flash-outline" trailingIcon="arrow-forward" onPress={press} fullWidth={i !== 1} />)}
        <BaseButton variant="primary" loading label="Đang kiểm tra tuyến đường" onPress={press} />
        <BaseButton variant="secondary" disabled label="Chưa chọn xe" onPress={press} />
        <View style={styles.row}>
          {(['ghost','outline','soft','solid'] as const).map(variant =>
            <IconButton key={variant} icon="locate" accessibilityLabel={variant} tone="gps" variant={variant} onPress={press} />)}
          <IconButton icon="reload" accessibilityLabel="Đang tải" loading onPress={press} />
          <IconButton icon="trash" accessibilityLabel="Xóa" disabled onPress={press} />
        </View>
        <SectionHeader title="Biểu mẫu" />
        <BaseInput label="Địa điểm" icon="location-outline" placeholder="Nhập địa chỉ" helperText="Chỉ minh họa" density="regular" />
        <BaseInput label="Tên xe" errorText="Vui lòng nhập tên xe" density="compact" />
        <BaseInput label="Trạng thái" disabled value="Đã khóa" />
        <View style={styles.row}>
          <ChoiceChip label="Sạc nhanh" tone="chargingDC" icon="flash" compact selected={selected} onPress={toggle} />
          <ChoiceChip label="Đang bảo trì" disabled selected={false} onPress={toggle} />
        </View>
        <SectionHeader title="Thẻ" />
        {(['default','outlined','elevated','flat','soft','hero','selected'] as const).map(variant =>
          <DriverCard key={variant} variant={variant} density={variant === 'hero' ? 'spacious' : 'compact'}>
            <ThemedText type="cardTitle">{variant}</ThemedText>
          </DriverCard>)}
        <SectionHeader title="Trạng thái" />
        <DriverResults status="loading" />
        <DriverEmpty icon="car-outline" title="Chưa có xe" description="Thêm xe để bắt đầu"
          action={<BaseButton label="Thêm xe mẫu" variant="soft" onPress={press} />} />
        <DriverResults status="error" retry={press} />
        <SectionHeader title="Kiểu chữ" />
        {(Object.keys(textStyles) as TextVariant[]).map(type =>
          <ThemedText key={type} type={type}>{type} · Sạc 85%</ThemedText>)}
      </DriverScreen>
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } });
