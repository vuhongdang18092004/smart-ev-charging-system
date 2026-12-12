import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiSuccess } from '@/src/types/api';
import type { StationChatContext, StationChatResult } from '../types/stationChat';

export async function askStationChat(input: { question: string; context?: StationChatContext | null }) {
  const { data } = await axiosClient.post<ApiSuccess<StationChatResult>>('/v1/station-chat/messages', input, { timeout: 20000 });
  return data.data;
}
