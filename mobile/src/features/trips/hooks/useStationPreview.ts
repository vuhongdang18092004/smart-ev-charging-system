import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError } from '@/src/lib/api/apiError';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { StationPreview } from '../schemas/stationPreview';
import { tripWorkflowService } from '../services/tripWorkflowService';
import { previewPrefix, type SuggestionSession } from '../utils/suggestionSession';
import { tripErrorMessage } from './useTripOperation';

const previewFreshMs = 3 * 60_000;

export interface PreviewState {
  data?: StationPreview;
  loading?: boolean;
  error?: string;
  retry?: () => void;
}

export function useStationPreview(session: SuggestionSession, stationId?: string, connectorId?: string, paused = false): PreviewState {
  const cache = useQueryClient();
  const { suggestion: { suggestion_id: id, result }, expiresAt } = session;
  const mode = result.mode;
  const station = result.stations.find(s => s.station_id === stationId);
  const port = mode === 'SINGLE_STOP_POSSIBLE' ? connectorId ?? station?.recommended_connector?.id : undefined;
  const enabled = !!station && (mode === 'NEARBY' || mode === 'NO_CHARGE_REQUIRED' || mode === 'SINGLE_STOP_POSSIBLE');
  const [attempt, retry] = useState(0);
  const key = [id, mode, stationId, port, attempt].join('/');
  const [state, setState] = useState<PreviewState & { key: string }>();
  const [invalid, setInvalid] = useState(false);
  if (state && state.key !== key) setState(undefined);

  useEffect(() => {
    const expire = () => {
      setInvalid(true);
      cache.removeQueries({ queryKey: [...previewPrefix, id] });
    };
    const timer = setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [cache, id, expiresAt]);

  useEffect(() => {
    if (paused || !enabled || !stationId || invalid || Date.now() >= expiresAt) return;
    let active = true;
    const queryKey = [...previewPrefix, id, mode, stationId, port ?? 'auto'];
    const cached = cache.getQueryState<StationPreview>(queryKey);
    const fresh = cached?.data && Date.now() - cached.dataUpdatedAt < previewFreshMs;
    // Keep in-flight requests shared by key. Cancelling locally cannot undo provider usage.
    const timer = setTimeout(async () => {
      if (Date.now() >= expiresAt) return;
      try {
        const data = await cache.fetchQuery({
          queryKey, staleTime: previewFreshMs, gcTime: previewFreshMs, retry: false,
          queryFn: () => tripWorkflowService.stationPreview(id, mode, stationId, port),
        });
        if (active && Date.now() < expiresAt) setState({ key, data });
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiError && error.status === 404) {
          cache.removeQueries({ queryKey: [...previewPrefix, id] });
          setInvalid(true);
          return;
        }
        const code = error instanceof ApiError ? error.code : undefined;
        const message = error instanceof ApiError && error.kind === 'timeout' ? 'Yêu cầu tính tuyến đã hết thời gian chờ.'
          : code === 'error.route-end-unreachable' && mode !== 'SINGLE_STOP_POSSIBLE'
          ? 'Không tìm được đường đến trạm này. Vui lòng chọn trạm khác.'
          : code === 'error.trip-plan-invalid' ? 'Phương án không còn khả thi. Hãy kiểm tra cổng sạc hoặc chọn trạm khác.'
          : tripErrorMessage(code) ?? copy.calculationFailed;
        setState({ key, error: message, retry: () => retry(n => n + 1) });
      }
    }, fresh ? 0 : 400);
    return () => { active = false; clearTimeout(timer); };
  }, [cache, enabled, expiresAt, id, invalid, key, mode, paused, port, stationId]);

  if (!enabled) return {};
  if (invalid) return { error: copy.previewExpired };
  return state?.key === key ? state : { loading: true };
}
