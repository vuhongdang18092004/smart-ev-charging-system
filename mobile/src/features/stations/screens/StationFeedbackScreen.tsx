import { useCallback, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { KeyboardAwareScreen } from '@/src/components/layout/KeyboardAwareScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { stationService } from '../services/stationService';
import { stationIdPattern } from '../utils/stationId';

const issueTypes = [
  { id: 'broken', label: 'Trụ sạc bị lỗi' },
  { id: 'occupied_wrong', label: 'Xe chắn chỗ sạc' },
  { id: 'closed', label: 'Trạm đóng cửa' },
  { id: 'wrong_info', label: 'Thông tin trạm không đúng' },
  { id: 'other', label: 'Sự cố khác' },
] as const;
const ratings = [1, 2, 3, 4, 5];

export function StationFeedbackScreen() {
  const { id, mode } = useLocalSearchParams<{ id?: string; mode?: string }>();
  if (typeof id !== 'string' || !stationIdPattern.test(id) || (mode !== 'review' && mode !== 'report')) {
    return <KeyboardAwareScreen><ThemedText>{DRIVER_COPY.invalidLink}</ThemedText></KeyboardAwareScreen>;
  }
  return <StationFeedback id={id} reporting={mode === 'report'} />;
}

function StationFeedback({ id, reporting }: { id: string; reporting: boolean }) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [issue, setIssue] = useState<string>();
  const [note, setNote] = useState('');
  const load = useCallback((signal: AbortSignal) => stationService.detail(id, signal), [id]);
  const { resource, retry } = useApiResource(['station', id], load);
  return (
    <KeyboardAwareScreen insetTop={false}>
      {resource.status === 'ready' ? <DriverCard>
        <ThemedText type="subtitle">{resource.data.station.name}</ThemedText>
        <ThemedText>{resource.data.station.address}</ThemedText>
      </DriverCard> : <DriverResults status={resource.status} retry={retry} />}
      <DriverCard>
        <ThemedText type="subtitle">{reporting ? 'Phân loại sự cố' : 'Trải nghiệm sạc thế nào?'}</ThemedText>
        <View style={styles.choices}>
          {reporting
            ? issueTypes.map(({ id, label }) => <ChoiceChip key={id} label={label} selected={issue === id} onPress={() => setIssue(id)} />)
            : ratings.map((value) => <ChoiceChip key={value} label={`${value} ★`} selected={rating === value}
              onPress={() => setRating(value)} />)}
        </View>
      </DriverCard>
      <DriverCard>
        <BaseInput label={reporting ? 'Mô tả chi tiết sự cố' : 'Nhận xét chi tiết'}
          value={note} onChangeText={setNote} multiline maxLength={500} />
        <ThemedText>{note.length}/500</ThemedText>
      </DriverCard>
      <DriverCard tone="subtle">
        <ThemedText>Chức năng gửi {reporting ? 'báo cáo' : 'đánh giá'} chưa khả dụng cho tài khoản tài xế.</ThemedText>
      </DriverCard>
      <BaseButton label={reporting ? 'Gửi báo cáo sự cố' : 'Gửi đánh giá'} icon="send-outline" disabled />
      <BaseButton label="Quay lại chi tiết trạm" secondary onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: '/stations/[id]', params: { id } });
      }} />
    </KeyboardAwareScreen>
  );
}
const styles = StyleSheet.create({ choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } });
