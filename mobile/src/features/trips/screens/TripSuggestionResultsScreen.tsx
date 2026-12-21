import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { TripResultsSheet, type SheetPosition } from '../components/TripResultsSheet';
import { BackHandler, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TripMapControls } from '../components/TripMapControls';
import { TripSummaryCard } from '../components/TripSummaryCard';
import { TripResultsPanel, type SheetContent } from '../components/TripResultsPanel';
import { useCurrentPosition } from '../../maps/hooks/useCurrentPosition';
import type { CameraCommand } from '../components/TripRouteMap';
import { DriverEmpty } from '@/src/components/base/DriverResults';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import { ApiError } from '@/src/lib/api/apiError';
import { useDeadline } from '../hooks/useDeadline';
import { estimateStations } from '../utils/manualStations';
import { useStationPreview } from '../hooks/useStationPreview';
import { useTripOperation } from '../hooks/useTripOperation';
import { SuggestionResponseError, tripWorkflowService as service } from '../services/tripWorkflowService';
import type { TripPlanPreview, TripPlanProgress, TripProgressStop, TripStop } from '../types/tripWorkflow';
import { tripPlanActions } from '../utils/tripPlanActions';
import { sessionLifetime, suggestionResultKey, type SuggestionSession } from '../utils/suggestionSession';
import { TripRouteMap } from '../components/TripRouteMap';

const log = createDevLogger('TripSuggestion');

export function TripSuggestionResultsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data } = useQuery<SuggestionSession>({
    queryKey: suggestionResultKey(id ?? ''),
    queryFn: skipToken,
  });
  const colors = Colors[useColorScheme()];
  return <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
    {data ? <SuggestionResults key={data.suggestion.suggestion_id} session={data} />
      : <DriverEmpty icon="time-outline" title="Không còn kết quả" description={copy.resultsUnavailable}
          action={<BaseButton label={copy.backToHome} onPress={() => router.dismissTo('/')} />} />}
  </SafeAreaView>;
}

function SuggestionResults({ session }: { session: SuggestionSession }) {
  const { suggestion: current, hasDestination, origin, destination, searchRadiusKm } = session;
  const result = current.result;
  const manualMode = result.mode === 'MULTI_STOP_REQUIRED';
  const [planDeadline, setPlanDeadline] = useState<number>();
  const [sessionMissing, setSessionMissing] = useState(false);
  const planExpired = useDeadline(planDeadline);
  const sessionElapsed = useDeadline(session.expiresAt);
  const sessionExpired = sessionMissing || sessionElapsed;
  const gps = useCurrentPosition();
  const [summaryExpanded, setExpanded] = useState(false);
  const [topPadding, setTopPadding] = useState<number>();
  const [height, setHeight] = useState(0);
  const [settled, setSettled] = useState({ position: 'closed' as SheetPosition, height: 0, container: 0 });
  const [fromList, setFromList] = useState(false);
  const [command, setCommand] = useState<CameraCommand>();
  const [selectedStationId, setSelection] = useState<string>();
  const selection = useRef<string | undefined>(undefined);
  const setSelectedStationId = useCallback((id?: string) => {
    selection.current = id;
    setSelection(id);
  }, []);
  const [sheetContent, setContent] = useState<SheetContent>('stations');
  const [sheetPosition, setPosition] = useState<SheetPosition>('closed');
  const [success, setSuccess] = useState('');
  const [blockedId, setBlockedId] = useState<string>();
  // A late response may update the accepted plan but must not reopen a dismissed sheet.
  const selectionRevision = useRef(0);
  const open = useCallback((content: SheetContent) => {
    selectionRevision.current++;
    setExpanded(false);
    setContent(content);
    setPosition(content === 'stations' ? 'collapsed' : 'expanded');
  }, []);
  const clearSelection = useCallback(() => {
    if (manualMode) return;
    selectionRevision.current++;
    setPosition('closed');
    setSelectedStationId(undefined);
    setCommand({ target: 'fit' });
  }, [manualMode, setSelectedStationId]);
  const close = useCallback(() => {
    selectionRevision.current++;
    setPosition('closed');
    setCommand({ target: 'hold' });
    log.debug('sheet dismissed');
  }, []);
  useFocusEffect(useCallback(() => {
    if (sheetPosition === 'closed') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheetContent === 'details' && fromList) open('stations');
      else close();
      return true;
    });
    return () => back.remove();
  }, [sheetPosition, sheetContent, fromList, open, close]));

  const onSettled = (position: SheetPosition, top: number) => {
    if (position !== sheetPosition) return;
    setSettled({ position, container: height, height: position === 'closed' ? 0 : Math.max(0, height - top) });
    if (position === 'expanded') setExpanded(false);
  };
  const sheetHeight = settled.container === height ? settled.height
    : height * (settled.position === 'expanded' ? 0.6 : settled.position === 'collapsed' ? 0.50 : 0);
  const compact = height - sheetHeight < 440 || summaryExpanded;
  const select = useCallback((id: string, viaList = false) => {
    if (selection.current === id && sheetContent === 'details' && sheetPosition === 'expanded') return;
    setSuccess('');
    setFromList(viaList);
    setSelectedStationId(id);
    open('details');
    setCommand({ target: 'station' });
  }, [open, setSelectedStationId, sheetContent, sheetPosition]);
  const automatic = useStationPreview(session, sheetContent === 'details'
    ? selectedStationId : undefined, sheetPosition === 'closed');
  const activeRoute = automatic.data;
  const previewCommand = useMemo<CameraCommand | undefined>(() =>
    activeRoute && command?.target === 'station' ? { target: 'fit' } : command, [activeRoute, command]);
  const previewMutation = useMutation({ mutationFn: service.preview });
  const progressMutation = useMutation({ mutationFn: service.progress, retry: false });
  const saving = useMutation({ mutationFn: service.save });
  const [preview, setPreview] = useState<TripPlanPreview>();
  const [canRecalculate, setCanRecalculate] = useState(false);
  const [progress, setProgress] = useState<TripPlanProgress>();
  const manual = useMemo<TripStop[]>(() => progress?.stops.map(({ station_id, connector_id }) =>
    ({ station_id, connector_id })) ?? [], [progress]);
  const [rejected, setRejected] = useState<TripPlanProgress>();
  const [saved, setSaved] = useState(false);
  const { run, error, setError } = useTripOperation();
  const busy = previewMutation.isPending || progressMutation.isPending || saving.isPending;
  const actions = tripPlanActions(result.mode, preview?.source);

  function prepare(stops: TripStop[]) {
    if (!hasDestination || result.mode !== 'NO_CHARGE_REQUIRED' || stops.length) return;
    if (sessionExpired || Date.now() >= session.expiresAt) {
      setError(copy.previewExpired);
      return;
    }
    void run('preview', async () => {
      setPreview(undefined);
      setSaved(false);
      const revision = selectionRevision.current;
      const verified = await previewMutation.mutateAsync({ suggestion_id: current.suggestion_id, source: 'suggested', stops });
      if (selectionRevision.current !== revision) return;
      if (!verified?.plan_id || verified.source !== 'suggested') throw new SuggestionResponseError(copy.calculationFailed);
      log.debug('plan verified', { mode: current.result.mode, source: verified.source });
      setPreview(verified);
      setSelectedStationId(stops[0]?.station_id);
      open('preview');
      setCommand({ target: 'fit' });
    }, copy.calculationFailed);
  }

  function save() {
    if (!actions.save || !preview?.plan_id || saved || busy || rejected || progress?.preview !== preview) return;
    if (planExpired || !planDeadline || Date.now() >= planDeadline) {
      setError('Phương án đã hết hiệu lực. Hãy xác minh lại trước khi lưu.');
      return;
    }
    void run('save', async () => {
      try {
        await saving.mutateAsync(preview.plan_id);
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === 'error.trip-preview-not-found') setPlanDeadline(0);
        throw cause;
      }
      setSaved(true);
    }, copy.saveTripFailed);
  }

  function editStops(stops: TripProgressStop[]) {
    if (!manualMode || busy) return;
    if (stops.length > 5) return setError('Hành trình đã đủ 5 điểm dừng.');
    if (stops.length && (sessionExpired || Date.now() >= session.expiresAt)) {
      setError(copy.previewExpired);
      return;
    }
    if (new Set(stops.map(stop => stop.station_id)).size !== stops.length) return setError('Trạm đã có trong hành trình.');
    const revision = selectionRevision.current;
    const adding = stops.length > manual.length;
    void run('progress', async () => {
      setSuccess('');
      setCanRecalculate(false);
      let partialAddition = false;
      setRejected(undefined);
      setBlockedId(undefined);
      if (stops.length === 0) {
        setPlanDeadline(undefined);
        setSelectedStationId(undefined);
        setProgress(undefined);
        setPreview(undefined);
      } else {
        const deadline = Date.now() + sessionLifetime;
        let updated: TripPlanProgress;
        try {
          log.debug('progress started', { count: stops.length });
          updated = await progressMutation.mutateAsync({ suggestion_id: current.suggestion_id, source: 'manual', stops });
          log.debug('progress completed', { blocked: !!updated.blocked_station, complete: !!updated.preview });
        } catch (cause) {
          if (cause instanceof ApiError && cause.code === 'error.trip-plan-invalid' && stops.some(s => s.connector_id)) {
            setCanRecalculate(true);
          }
          if (cause instanceof ApiError && cause.code === 'error.trip-preview-not-found') setSessionMissing(true);
          throw cause;
        }
        partialAddition = adding && !updated.preview;
        if (updated.blocked_station) {
          setBlockedId(stops[updated.stops.length]?.station_id);
          setRejected(updated);
          if (revision === selectionRevision.current) {
            open('itinerary');
            setCommand({ target: 'blocked' });
          }
          return;
        }
        setPlanDeadline(updated.preview ? deadline : undefined);
        setProgress(updated);
        setPreview(updated.preview ?? undefined);
      }
      log.debug('accepted stops updated', { count: stops.length });
      if (revision === selectionRevision.current) {
        if (adding) setSuccess(partialAddition ? 'Đã thêm trạm. Hãy chọn trạm tiếp theo.' : 'Đã thêm trạm. Hành trình đã đủ pin tới đích.');
        open(partialAddition ? 'stations' : 'itinerary');
        setCommand({ target: 'fit' });
      }
      setSaved(false);
    }, copy.calculationFailed);
  }

  function moveStop(index: number, offset: number) {
    if (index + offset < 0 || index + offset >= manual.length) return;
    const reordered = [...manual];
    const [stop] = reordered.splice(index, 1);
    reordered.splice(index + offset, 0, stop);
    editStops(reordered);
  }

  const previewStation = preview?.stops[0];
  const routeView = rejected ? 'rejected' : progress ? 'accepted'
    : preview && (!previewStation || selectedStationId === previewStation.station_id) ? 'preview' : 'base';
  const mapProgress = rejected ?? progress;
  const reserve = result.battery_reserve_point;
  const previewStationId = activeRoute ? selectedStationId : undefined;
  const route = useMemo(() => {
    if (mapProgress) return {
      points: [...mapProgress.reachable, ...mapProgress.beyond_reserve],
      reachable: mapProgress.reachable, beyondReserve: mapProgress.beyond_reserve,
    };
    if (activeRoute) return {
      points: result.mode === 'NO_CHARGE_REQUIRED' ? result.polyline : activeRoute.polyline,
      extension: result.mode === 'NO_CHARGE_REQUIRED' ? activeRoute.polyline : undefined,
      previewStationId,
    };
    if (routeView === 'preview' && preview) return { points: preview.polyline };
    const points = result.polyline;
    if (!actions.manual || !reserve) return { points };
    return { points, reachable: [...points.slice(0, reserve.segment_index + 1), reserve],
      beyondReserve: [reserve, ...points.slice(reserve.segment_index + 1)] };
  }, [mapProgress, reserve, result.polyline, preview, actions.manual, routeView, result.mode, activeRoute, previewStationId]);

  const stations = result.corridor_stations.length ? result.corridor_stations : result.stations;
  const nextRange = progress ? progress.remaining_range_km : result.trip_summary.initial_range_km;
  const estimates = useMemo(() => manualMode ? estimateStations(stations, manual, origin, nextRange) : undefined,
    [manualMode, stations, manual, origin, nextRange]);
  const pending = progressMutation.isPending ? progressMutation.variables?.stops : undefined;
  const expired = manualMode && !!progress?.preview && planExpired && !saved;
  const feedback = (!expired && !saved && success) || gps.locationError;
  const notice = error || (busy ? (saving.isPending ? copy.savingTrip : manualMode ? 'Đang xác minh hành trình…' : copy.calculating)
    : rejected ? copy.stopUnreachable(rejected.blocked_station ?? '')
    : feedback ? feedback
    : activeRoute && result.mode === 'NO_CHARGE_REQUIRED' ? 'Tuyến chính A → B · Đoạn tím B → trạm'
    : routeView === 'preview' ? [copy.preview, previewStation?.station_name].filter(Boolean).join(' · ')
    : !stations.length && result.mode === 'NO_CHARGE_REQUIRED' ? copy.emptyDestination
    : !stations.length && result.mode === 'NEARBY' ? copy.emptySuggestions : undefined);

  return <GestureHandlerRootView style={{ flex: 1 }}>
    <View style={{ flex: 1 }} onLayout={event => setHeight(event.nativeEvent.layout.height)}>
      <TripRouteMap estimates={estimates} {...route} origin={origin} destination={destination} stations={stations} stops={manual}
        rejectedStationId={blockedId} pendingStationId={pending?.find(stop => !manual.some(item => item.station_id === stop.station_id))?.station_id}
        selectedStationId={selectedStationId} onSelect={select} location={gps.location} command={previewCommand} topPadding={topPadding} bottomPadding={sheetHeight} compact={compact}
        cameraPaused={settled.position !== sheetPosition} />
      <View pointerEvents="box-none" style={{ flex: 1, marginBottom: sheetHeight }}>
        <TripSummaryCard origin={origin} destination={destination} rejected={!!rejected} expired={expired}
        result={result} radius={searchRadiusKm} count={manual.length} progress={progress}
        expanded={summaryExpanded} toggle={() => setExpanded(!summaryExpanded)} onHeight={setTopPadding} notice={notice} />
        <TripMapControls list={() => open('stations')} locating={gps.locating} compact={compact}
        locate={async () => { if (await gps.locate()) setCommand({ target: 'location' }); }}
        fit={() => setCommand({ target: 'fit' })} itinerary={actions.manual ? () => open('itinerary') : undefined} />
      </View>
    </View>
    <TripResultsSheet containerHeight={height} visibleHeight={sheetHeight} position={sheetPosition} onSettled={onSettled}>
      <TripResultsPanel pendingLabel={pending && (pending.length < manual.length ? 'Đang cập nhật sau khi bỏ trạm…'
        : pending.length > manual.length ? 'Đang xác minh điểm dừng…'
        : pending.some((stop, index) => stop.station_id !== manual[index]?.station_id) ? 'Đang kiểm tra thứ tự mới…' : 'Đang xác minh các chặng…')}
        clearStation={clearSelection}
        verifying={!!pending?.some(stop => stop.station_id === selectedStationId && !manual.some(s => s.station_id === selectedStationId))}
        estimates={estimates} planExpired={planExpired} sessionExpired={sessionExpired}
        origin={origin} destination={destination} automatic={automatic} result={result} content={sheetContent} selectedStationId={selectedStationId}
        canRecalculate={canRecalculate} manual={manual} progress={progress} preview={preview} rejected={rejected} saved={saved} saving={saving.isPending}
        error={error} busy={busy} close={close} select={id => select(id, true)} showItinerary={() => open('itinerary')} prepare={prepare}
        editStops={editStops} moveStop={moveStop} save={save} showPreview={() => open('preview')} showList={() => open('stations')}
        restore={() => { setError(''); setRejected(undefined); setBlockedId(undefined); setCommand({ target: 'fit' }); }} />
    </TripResultsSheet>
  </GestureHandlerRootView>;
}
