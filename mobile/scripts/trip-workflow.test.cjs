const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');

const stored = new Map();
const calls = [];
const mocks = {
  '@react-native-async-storage/async-storage': {
    getItem: async (key) => stored.get(key),
    setItem: async (key, value) => { stored.set(key, value); },
  },
  '@/src/lib/api/axiosClient': {
    axiosClient: {
      post: async (url, body) => {
        calls.push([url, body]);
        if (url === '/v1/suggestions/stations') {
          return { status: 200, data: { success: true, data: {
            suggestion_id: '10000000-0000-4000-8000-000000000002',
            result: {
              mode: 'NEARBY',
              trip_summary: { initial_range_km: 100, direct_distance_km: null },
              stations: [], corridor_stations: [], polyline: [],
            },
          } } };
        }
        return { data: { success: true, data: { route_plan_id: 'route', plan_id: 'preview', trip_id: 'trip' } } };
      },
    },
  },
};
const loaded = new Map();

function loadSource(filename) {
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const source = new Module(filename, require.main);
  loaded.set(filename, source);
  source.paths = module.paths;
  source.require = (id) => mocks[id] ?? (id.startsWith('@/') ? loadSource(path.resolve(__dirname, '..', id.slice(2) + '.ts'))
    : id.startsWith('.')
    ? loadSource(path.resolve(path.dirname(filename), id + '.ts'))
    : require(id));
  const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  source._compile(result.outputText, filename);
  return source.exports;
}

const trips = (...parts) => path.resolve(__dirname, '../src/features/trips', ...parts);

test('direct results render the validated destination list and a distinct empty state', () => {
  const { tripSuggestionResponseSchema } = loadSource(trips('schemas/tripSuggestionResponse.ts'));
  const { TRIP_COPY } = loadSource(trips('constants/tripCopy.ts'));
  const result = {
    mode: 'NO_CHARGE_REQUIRED', trip_summary: { initial_range_km: 120, direct_distance_km: 50 },
    polyline: [{ latitude: 21, longitude: 105 }, { latitude: 21.2, longitude: 105.2 }],
    corridor_stations: [], stations: [{
      station_id: vehicleId, station_name: 'Station near B', address: 'Test', rank: 1,
      latitude: 21.201, longitude: 105.2, compatible_connectors: [], recommended_connector: null,
      geographic_distance_from_destination_km: 1, distance_from_origin_km: 51, total_distance_km: null,
      drive_time_min: null, energy_needed_kwh: null, soc_on_arrival: null, soc_on_departure: null,
      soc_at_destination: null, charge_time_min: null, estimated_cost_vnd: null,
    }],
  };
  const session = { hasDestination: true, suggestion: tripSuggestionResponseSchema.parse({
    success: true, data: { suggestion_id: vehicleId, result },
  }).data };
  const filename = trips('components/TripResultsPanel.tsx');
  const screen = new Module(filename, module);
  const stubs = {
    react: { useMemo: fn => fn(), useState: value => [value] },
    '@gorhom/bottom-sheet': {
      BottomSheetFlatList: props => [props.ListHeaderComponent, ...props.data.map(item => props.renderItem({ item }))],
      BottomSheetScrollView: 'ScrollView',
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => ({ data: session }), useMutation: () => ({}) },
    'expo-router': { useRouter: () => ({}), useLocalSearchParams: () => ({}) },
    'react-native': { StyleSheet: { create: styles => styles }, View: 'View', Pressable: 'Pressable' },
    '@/constants/theme': { Colors: { light: {} } },
    '@/hooks/use-color-scheme': { useColorScheme: () => 'light' },
    '@/src/constants/theme': { spacing: {}, typography: {}, radius: {} },
    '@/src/lib/logging/devLogger': { createDevLogger: () => ({}) },
    '../constants/tripCopy': { TRIP_COPY },
    '../hooks/useDeadline': { useDeadline: () => false },
    '../utils/manualStations': loadSource(trips('utils/manualStations.ts')),
    '../utils/tripPlanActions': loadSource(trips('utils/tripPlanActions.ts')),
    '../utils/suggestionSession': { suggestionResultKey: () => [] },
    '../hooks/useTripOperation': { useTripOperation: () => ({}) },
    '../services/tripWorkflowService': { tripWorkflowService: {} },
  };
  screen.require = name => stubs[name] ?? new Proxy({}, { get: (_, key) => String(key) });
  screen._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  function render(node) {
    if (Array.isArray(node)) return node.map(render).join(' ');
    if (!node || typeof node !== 'object') return String(node ?? '');
    if (typeof node.type === 'function') return render(node.type(node.props));
    return [node.props.label, render(node.props.children)].join(' ');
  }
  const panel = screen.exports.TripResultsPanel;
  const stations = Array.from({ length: 8 }, (_, i) => ({ station_id: String(i), station_name: 'S' + i,
    compatible_connectors: [{ id: 'ccs', current_type: 'DC' }] }));
  const manualResult = { mode: 'MULTI_STOP_REQUIRED', stations: [], corridor_stations: stations };
  let chosen, pending, closed = 0;
  const draw = (overrides = {}) => panel({ result: manualResult, manual: [], content: 'details',
    selectedStationId: '0', selectedConnectorId: chosen, chooseConnector: id => { chosen = id; },
    editStops: stops => { pending = stops; }, close: () => closed++, ...overrides }).props.children;
  const [header, list] = draw({ content: 'stations' });
  assert.equal(list.props.data.length, 8);
  assert.equal(list.props.style.flex, 1);
  assert.equal(header.props.children.at(-1).props.accessibilityLabel, 'Đóng bảng');
  for (const content of ['stations','details','itinerary']) draw({ content })[0].props.children.at(-1).props.onPress();
  assert.equal(closed, 3);
  const children = node => Array.isArray(node) ? node.flatMap(children)
    : node?.props ? [node.props, ...children(node.props.children)] : [];
  const button = label => children(draw()[1]).find(p => p.label?.startsWith(label));
  button('Cổng 1').onPress();
  assert.equal(chosen, 'ccs');
  assert.equal(pending, undefined);
  button('Tự động chọn cổng').onPress();
  assert.equal(chosen, undefined);
  assert.equal(pending, undefined);
  const confirm = props => children(draw(props)[2]).find(p => p.label);
  assert.equal(confirm().label, 'Thêm vào hành trình');
  confirm().onPress();
  assert.deepEqual(pending, [{station_id:'0'}]);
  button('Cổng 1').onPress();
  confirm().onPress();
  assert.deepEqual(pending, [{station_id:'0', connector_id:'ccs'}]);
  assert.equal(confirm({ verifying:true, busy:true }).label, 'Đang xác minh chặng...');
  assert.equal(confirm({ verifying:true, busy:true }).disabled, true);
  assert.match(render(draw({error:'Mất kết nối mạng'})[2]), /Mất kết nối mạng/);
  const filled = render(screen.exports.TripResultsPanel({ result: session.suggestion.result, content: 'stations', manual: [] }));
  assert.ok(filled.includes('Station near B') && filled.includes(TRIP_COPY.destinationStations));
  assert.ok(filled.includes('Cách điểm đến khoảng 1 km'));
  const detail = render(screen.exports.TripResultsPanel({
    result: session.suggestion.result, content: 'details', selectedStationId: vehicleId, manual: [],
  }));
  assert.ok(detail.includes('Chi tiết trạm') && detail.includes('Danh sách'));
  assert.ok(!filled.includes(TRIP_COPY.emptyDestination));
  session.suggestion.result.stations = [];
  const empty = render(screen.exports.TripResultsPanel({ result: session.suggestion.result, content: 'stations', manual: [] }));
  assert.ok(empty.includes(TRIP_COPY.emptyDestination) && empty.includes(TRIP_COPY.directPreview));
  assert.ok(!empty.includes('Station near B'));
  const timelineFile = trips('components/ManualTimeline.tsx');
  const timeline = new Module(timelineFile, module);
  timeline.require = screen.require;
  timeline._compile(ts.transpileModule(fs.readFileSync(timelineFile, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, timelineFile);
  const stops = ['North', 'South'].map(station_name => ({ station_name, station_id: station_name,
    arrival_soc: .2, departure_soc: .8, distance_km: 77, driving_minutes: 90 }));
  const text = render(timeline.exports.ManualTimeline({ manual: stops, progress: { stops, remaining_range_km: 90,
    last_leg: { distance_km: 55, driving_minutes: 40 }, preview: { destination_soc: .15 } },
    result: { trip_summary: { initial_range_km: 100 }, corridor_stations: [] } }));
  assert.match(text, /Xuất phát.*North.*South.*55 km.*40 phút lái.*Điểm đến.*15%/);
});

test('suggestion UI separates provider, validation and quota failures', async () => {
  const { ApiError } = loadSource(path.resolve(__dirname, '../src/lib/api/apiError.ts'));
  const { TRIP_COPY: copy } = loadSource(trips('constants/tripCopy.ts'));
  let message, quota = false;
  mocks.react = { useState: () => ['', value => { message = value; }], useRef: () => ({ current: false }) };
  const { useTripOperation } = loadSource(trips('hooks/useTripOperation.ts'));
  delete mocks.react;
  const { run } = useTripOperation(() => { quota = true; });
  for (const [status, code, expected] of [
    [502, 'suggestion-map-invalid', copy.invalidRoute], [503, 'suggestion-map-unavailable', copy.mapUnavailable],
    [504, 'suggestion-map-timeout', 'Dịch vụ bản đồ phản hồi chậm. Vui lòng thử lại.'], [400, 'invalid-request', copy.invalidParameters],
    [429, 'suggestion-quota-exhausted', ''],
  ]) {
    await run('suggest', async () => { throw new ApiError(status, 'error.' + code); }, copy.calculationFailed);
    assert.equal(message, expected);
  }
  assert.equal(quota, true);
  await run('progress', async () => { throw new ApiError(503, 'error.trip-map-quota'); }, '');
  assert.match(message, /hết hạn mức/);
  let release, count = 0;
  const action = () => new Promise(resolve => { count++; release = resolve; });
  const pending = run('progress', action, '');
  await run('progress', action, '');
  await run('save', action, '');
  assert.equal(count, 1);
  release();
  await pending;
});
const { tripMapGeometry } = loadSource(trips('utils/tripMapGeometry.ts'));

test('VietMap preserves the split, endpoints, blocked station and GeoJSON axis order', () => {
  const start = { latitude: 21, longitude: 105 };
  const limit = { latitude: 21.5, longitude: 106 };
  const end = { latitude: 20, longitude: 107 };
  const points = [start, limit, end];
  const map = tripMapGeometry({ points, reachable: [start, limit], beyondReserve: [limit, end], endLabel: 'Blocked' });
  assert.deepEqual(map.lines.map(line => line.id), ['reachable', 'beyond']);
  const blocked = tripMapGeometry({ points, reachable: [start, limit], beyondReserve: [limit, end], rejectedStationId: 'b' });
  assert.deepEqual(blocked.blockedBounds, { south: 20, north: 21.5, west: 106, east: 107 });
  assert.deepEqual(map.lines[0].shape.coordinates, [[105, 21], [106, 21.5]]);
  assert.deepEqual(map.lines[1].shape.coordinates, [[106, 21.5], [107, 20]]);
  assert.deepEqual(map.markers.find(m => m.id === 'limit').coordinate, [106, 21.5]);
  assert.equal(map.markers.find(m => m.id === 'end').label, 'Blocked');
  assert.deepEqual([map.west, map.east, map.south, map.north], [105, 107, 20, 21.5]);
  assert.deepEqual(tripMapGeometry({ points }).lines.map(line => line.id), ['route']);
  assert.deepEqual(tripMapGeometry({ points, reachable: points, beyondReserve: [] }).lines.map(line => line.id), ['reachable']);
  assert.equal(tripMapGeometry({ points: [start] }), null);
  assert.equal(tripMapGeometry({ points: [start, { latitude: 99, longitude: 10 }] }), null);
});

test('VietMap joins stops by station id, keeps route order and omits missing coordinates', () => {
  const points = [{ latitude: 21, longitude: 106 }, { latitude: 22, longitude: 107 }];
  const stations = ['a', 'b', 'c', 'c'].map((station_id, i) => ({
    station_id, station_name: station_id, latitude: 20 + i, longitude: 105 + i,
  }));
  stations.push({ station_id: 'missing' });
  const stops = [{ station_id: 'c' }, { station_id: 'a' }];
  const preview = tripMapGeometry({ points, stations, stops });
  assert.deepEqual(preview.markers.slice(0, -2).map(m => [m.id, m.symbol]), [['a', '2'], ['b', '⚡'], ['c', '1']]);
  assert.equal(preview.west, 105);
  assert.equal(tripMapGeometry({ points, stations }).markers.length, 5);
});
const { readTripDraft, saveTripDraft } = loadSource(trips('services/tripDraftStorage.ts'));
const { initialTripDraft } = loadSource(trips('schemas/tripDraftSchema.ts'));
const { toSuggestionInput } = loadSource(trips('utils/tripSuggestionInput.ts'));
const { SuggestionResponseError, tripWorkflowService } = loadSource(trips('services/tripWorkflowService.ts'));
const vehicleId = '10000000-0000-4000-8000-000000000001';
const draft = {
  ...initialTripDraft,
  vehicleId,
  origin: { input: 'Hà Nội', coordinates: { latitude: 21.03, longitude: 105.8 } },
  initialSoc: 40,
  reserveSoc: 20,
  searchRadiusKm: 15,
};

test('restores latest draft per driver and maps percentages and optional destination', async () => {
  assert.equal((await readTripDraft('driver-a')).initialSoc, 100);
  await Promise.all([saveTripDraft('driver-a', initialTripDraft), saveTripDraft('driver-a', draft)]);
  assert.equal((await readTripDraft('driver-b')).vehicleId, null);
  const input = toSuggestionInput(await readTripDraft('driver-a'));
  assert.deepEqual(input, {
    user_vehicle_id: vehicleId,
    origin: { latitude: 21.03, longitude: 105.8, address: 'Hà Nội' },
    destination: null,
    initial_soc: 0.4,
    target_soc: 0.85,
    reserve_soc: 0.2,
    search_radius_km: 15,
  });
  assert.throws(() => toSuggestionInput({ ...draft, destination: { input: 'Hải Phòng', coordinates: null } }));
  assert.throws(() => toSuggestionInput({ ...draft, targetSoc: 20 }));
});

test('restores old drafts with a default and sends the current selection before saving', async () => {
  const { searchRadiusKm, ...oldDraft } = draft;
  assert.equal(searchRadiusKm, 15);
  stored.set('chargeops:trip-draft:v1:legacy', JSON.stringify(oldDraft));
  const restored = await readTripDraft('legacy');
  assert.deepEqual(restored, { ...oldDraft, searchRadiusKm: 10 });
  for (const radius of [5, 10, 15, 20]) {
    assert.equal(toSuggestionInput({ ...restored, searchRadiusKm: radius }).search_radius_km, radius);
  }
  assert.equal((await readTripDraft('legacy')).searchRadiusKm, 10);
  assert.throws(() => toSuggestionInput({ ...restored, searchRadiusKm: 12 }));
});

test('suggest and preview do not call the save endpoint', async () => {
  const response = await tripWorkflowService.suggest(toSuggestionInput(draft));
  assert.equal(response.result.mode, 'NEARBY');
  assert.deepEqual(response.result.stations, []);
  await tripWorkflowService.preview({ suggestion_id: 'suggestion', source: 'suggested', stops: [] });
  assert.deepEqual(calls.map(([url]) => url), ['/v1/suggestions/stations', '/v1/trips/preview']);
  await tripWorkflowService.save('preview');
  assert.deepEqual(calls.at(-1), ['/v1/trips', { plan_id: 'preview' }]);
});

test('a single selected stop requests progress and preserves the remaining red route', async (context) => {
  const { axiosClient } = mocks['@/src/lib/api/axiosClient'];
  const input = { suggestion_id: 'suggestion', source: 'manual', stops: [{ station_id: vehicleId }] };
  const progress = {
    reachable: [{ latitude: 10, longitude: 106 }, { latitude: 10, longitude: 107 }],
    beyond_reserve: [{ latitude: 10, longitude: 107 }, { latitude: 10, longitude: 108 }],
    remaining_range_km: 100, blocked_station: null, preview: null, stops: [{ station_id: vehicleId, connector_id: vehicleId, station_name: 'A', distance_km: 5, driving_minutes: 7, arrival_soc: .2, departure_soc: .8, energy_kwh: 36, power_kw: 60, charging_minutes: 36, cost_vnd: 1000 }],
  };
  const post = context.mock.method(axiosClient, 'post', async () => ({ data: { success: true, data: progress } }));
  assert.deepEqual(await tripWorkflowService.progress(input), progress);
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(post.mock.calls[0].arguments.slice(0, 2), ['/v1/trips/progress', input]);
  await assert.rejects(tripWorkflowService.progress({ ...input, stops: [{ station_id: 'other' }] }), SuggestionResponseError);
  await assert.rejects(tripWorkflowService.progress({ ...input, stops: [{ station_id: vehicleId, connector_id: 'wrong' }] }), SuggestionResponseError);
});

test('a malformed HTTP success is a response validation error', async (context) => {
  const { axiosClient } = mocks['@/src/lib/api/axiosClient'];
  context.mock.method(axiosClient, 'post', async () => ({ status: 200, data: { success: true, data: {} } }));
  await assert.rejects(() => tripWorkflowService.suggest(toSuggestionInput(draft)), SuggestionResponseError);
});

test('development logger filters values before sending them to the Console', (context) => {
  const loggerPath = path.resolve(__dirname, '../src/lib/logging/devLogger.ts');
  const printer = context.mock.method(console, 'debug', () => undefined);
  loadSource(loggerPath).createDevLogger('Test').debug('disabled');
  assert.equal(printer.mock.callCount(), 0);
  globalThis.__DEV__ = true;
  context.after(() => { delete globalThis.__DEV__; });
  loaded.delete(loggerPath);
  const { createDevLogger } = loadSource(loggerPath);
  createDevLogger('Test').debug('test', {
    method: 'POST', endpoint: 'https://secret.test/v1/trips/abc123?token=very-secret',
    body: {
      origin: { latitude: 21.028511, longitude: 105.804817, address: 'Private address' },
      email: 'test@example.test', password: 'VerySecretPassword', otp: '123456',
      access_token: 'access-secret', api_key: 'key-secret', initial_soc: 0.2, stations: [{ name: 'Private name' }],
    },
  });
  const details = printer.mock.calls[0].arguments[1];
  assert.deepEqual(details, { method: 'POST', endpoint: '/v1/trips/:param', body: {
    origin: '[redacted]', email: '[redacted]', password: '[redacted]', otp: '[redacted]',
    access_token: '[redacted]', api_key: '[redacted]', initial_soc: 0.2, stations: { count: 1 },
  } });
});

test('only multi-stop mode can plan manually and save a verified manual preview', () => {
  const { SUGGESTION_MODES } = loadSource(trips('schemas/tripSuggestionResponse.ts'));
  const { tripPlanActions } = loadSource(trips('utils/tripPlanActions.ts'));
  assert.equal(SUGGESTION_MODES.length, 6);
  for (const mode of SUGGESTION_MODES) {
    const manual = mode === 'MULTI_STOP_REQUIRED';
    assert.deepEqual(tripPlanActions(mode), { manual, save: false });
    assert.deepEqual(tripPlanActions(mode, 'suggested'), { manual, save: false });
    assert.deepEqual(tripPlanActions(mode, 'manual'), { manual, save: manual });
  }
  assert.deepEqual(tripPlanActions(undefined, 'manual'), { manual: false, save: false });
});

test('NEARBY fits the origin alone or with valid stations without fabricating a route', () => {
  const origin = { latitude: 21, longitude: 105 };
  const empty = tripMapGeometry({ origin, destination: null, points: [], stations: [] });
  assert.deepEqual(empty.markers.map(m => m.id), ['start']);
  assert.equal(empty.west, empty.east);
  assert.equal(empty.north, empty.south);
  const station = { station_id: 's', station_name: 'S', latitude: 22, longitude: 106, rank: 1 };
  const map = tripMapGeometry({ origin, points: [], stations: [station, station,
    { ...station, station_id: 'x', longitude: NaN }, { ...station, station_id: 'y', longitude: 190 }] });
  assert.deepEqual(map.lines, []);
  assert.deepEqual(map.markers.map(m => m.symbol), ['⚡1', 'A']);
  assert.deepEqual([map.west, map.east, map.south, map.north], [105, 106, 21, 22]);
});

test('manual edits keep all stations and the real destination even for a blocked leg', () => {
  const origin = { latitude: 21, longitude: 105 };
  const destination = { latitude: 23, longitude: 107 };
  const stations = ['a', 'b', 'c'].map((station_id, i) => ({
    station_id, station_name: station_id, latitude: 21 + i / 10, longitude: 106,
  }));
  const geometry = (stops, rejectedStationId) => tripMapGeometry({
    points: [origin, stations[2]], origin, destination, stations, stops, rejectedStationId,
  });
  const before = geometry(stations.slice(0, 2));
  const after = geometry([stations[1], stations[0]], 'c');
  assert.deepEqual(before.markers.map(m => m.symbol), ['1', '2', '⚡', 'A', 'B']);
  assert.deepEqual(after.markers.map(m => m.symbol), ['2', '1', '×', 'A', 'B']);
  assert.equal(after.markers[2].warning, true);
  assert.deepEqual(after.markers.at(-1).coordinate, [107, 23]);
  assert.deepEqual(geometry([]).markers.map(m => m.symbol), ['⚡', '⚡', '⚡', 'A', 'B']);
});

test('result screen keeps selection by ID across geometry changes and ignores stale previews', async () => {
  const origin = { latitude: 21, longitude: 105 };
  const destination = { latitude: 22, longitude: 106 };
  const result = {
    mode: 'SINGLE_STOP_POSSIBLE', stations: [{ station_id: 'a' }, { station_id: 'b' }],
    corridor_stations: [], polyline: [origin, destination],
  };
  result.trip_summary = { initial_range_km: 100 };
  const session = { expiresAt: Date.now() + 1200000, origin, destination, hasDestination: true, suggestion: { suggestion_id: 'id', result } };
  const state = [];
  let index, request, finish, back, cleanup, requests = 0;
  const hooks = {
    useMemo: fn => fn(), useCallback: fn => fn,
    useRef: initial => state[index++] ??= { current: initial },
    useState: initial => {
      const i = index++;
      if (!(i in state)) state[i] = initial;
      return [state[i], value => { state[i] = value; }];
    },
  };
  const mocks = {
    react: hooks,
    'react-native': { View: 'View', BackHandler: { addEventListener: (_, fn) => {
      assert.equal(back, undefined);
      back = fn; return { remove: () => { back = undefined; } };
    } } }, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@tanstack/react-query': {
      useQuery: () => ({ data: session }),
      useMutation: () => ({ mutateAsync: () => {
        requests++;
        return new Promise(resolve => { finish = resolve; });
      } }),
    },
    'expo-router': { useRouter: () => ({}), useLocalSearchParams: () => ({}), useFocusEffect: fn => { cleanup?.(); cleanup = fn(); } },
    '@/constants/theme': { Colors: { light: {} } },
    '@/hooks/use-color-scheme': { useColorScheme: () => 'light' },
    '@/src/lib/logging/devLogger': { createDevLogger: () => ({ debug() {} }) },
    '../constants/tripCopy': loadSource(trips('constants/tripCopy.ts')),
    '../hooks/useDeadline': { useDeadline: () => false },
    '../utils/manualStations': loadSource(trips('utils/manualStations.ts')),
    '../utils/tripPlanActions': loadSource(trips('utils/tripPlanActions.ts')),
    '../utils/suggestionSession': { suggestionResultKey: () => [], sessionLifetime: 600000 },
    '../hooks/useStationPreview': { useStationPreview: (session, id, port) => ({ id, port }) },
    '../../maps/hooks/useCurrentPosition': { useCurrentPosition: () => ({}) },
    '../hooks/useTripOperation': { useTripOperation: () => ({ setError() {}, run: (_, fn) => { request = fn(); } }) },
    '../services/tripWorkflowService': { tripWorkflowService: {} },
  };
  const filename = trips('screens/TripSuggestionResultsScreen.tsx');
  const screen = new Module(filename, module);
  screen.require = name => mocks[name] ?? new Proxy({}, { get: (_, key) => String(key) });
  screen._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  function render() {
    index = 0;
    const child = screen.exports.TripSuggestionResultsScreen().props.children;
    const [canvas, sheet] = child.type(child.props).props.children;
    const [map, overlay] = canvas.props.children;
    return { map: map.props, panel: sheet.props.children.props, sheet: sheet.props,
      controls: overlay.props.children[1].props };
  }
  assert.equal(render().sheet.position, 'closed');
  render().controls.list();
  assert.equal(render().sheet.position, 'collapsed');
  assert.equal(render().panel.content, 'stations');
  render().panel.select('a');
  assert.equal(render().sheet.position, 'expanded');
  assert.equal(render().panel.automatic.id, 'a');
  assert.equal(render().map.selectedStationId, 'a');
  assert.equal(back(), true);
  assert.equal(render().panel.content, 'stations');
  assert.equal(back(), true);
  assert.equal(render().sheet.position, 'closed');
  assert.equal(back, undefined);
  assert.equal(render().panel.automatic.id, undefined);
  assert.equal(render().map.points, result.polyline);
  render().map.onSelect('a');
  assert.equal(render().panel.automatic.id, 'a');
  render().panel.chooseConnector('test');
  assert.equal(render().panel.automatic.port, 'test');
  render().map.onSelect('b');
  assert.equal(render().panel.selectedConnectorId, undefined);
  assert.equal(back(), true);
  assert.equal(render().sheet.position, 'closed');
  render().map.onSelect('a');
  result.stations = result.stations.map(station => ({ ...station }));
  result.polyline = [...result.polyline];
  const selected = render();
  assert.equal(selected.map.selectedStationId, 'a');
  selected.map.onSelect('a');
  assert.equal(render().map.command, selected.map.command);
  assert.equal(selected.panel.selectedStationId, 'a');
  assert.equal(selected.panel.content, 'details');
  assert.equal(requests, 0);
  result.mode = 'NO_CHARGE_REQUIRED';
  render().panel.prepare([]);
  render().map.onSelect('b');
  finish({ plan_id: 'old', source: 'suggested', stops: [{ station_id: 'a' }] });
  await request;
  assert.equal(render().map.selectedStationId, 'b');
  assert.equal(render().map.points, result.polyline);
  assert.equal(requests, 1);
  result.mode = 'MULTI_STOP_REQUIRED';
  result.corridor_stations = result.stations;
  result.stations = [];
  render().map.onSelect('a');
  assert.deepEqual(render().panel.manual, []);
  assert.equal(requests, 1);
  render().panel.editStops([{ station_id: 'a' }]);
  finish({ stops: [], blocked_station: 'A', reachable: [], beyond_reserve: result.polyline });
  await request;
  assert.deepEqual(render().panel.manual, []);
  assert.equal(render().map.rejectedStationId, 'a');
  assert.equal(requests, 2);
  const a = { station_id: 'a' };
  render().panel.editStops([a]);
  finish({ stops: [a], blocked_station: null, reachable: result.polyline, beyond_reserve: [] });
  await request;
  assert.equal(render().panel.content, 'stations');
  assert.equal(render().sheet.position, 'collapsed');
  render().panel.close();
  assert.equal(render().sheet.position, 'closed');
  render().controls.itinerary();
  assert.deepEqual(render().panel.manual, [a]);
  render().panel.editStops([a, a]);
  render().sheet.onSettled('collapsed', 300);
  render().sheet.onSettled('closed', 500);
  render().controls.list();
  render().panel.select('b');
  assert.equal(requests, 3);
  render().panel.editStops([a, { station_id: 'b' }]);
  finish({ stops: [a], blocked_station: 'B', reachable: [], beyond_reserve: result.polyline });
  await request;
  assert.deepEqual(render().panel.manual, [a]);
  assert.equal(render().map.rejectedStationId, 'b');
  render().panel.save();
  render().panel.restore();
  assert.equal(render().map.rejectedStationId, undefined);
  assert.deepEqual(render().panel.progress.stops, [a]);
  assert.equal(requests, 4);
  render().panel.editStops([a]);
  finish({ stops: [a], blocked_station: null, reachable: result.polyline, beyond_reserve: [],
    preview: { source: 'manual', plan_id: 'expired', stops: [a] } });
  await request;
  const now = Date.now;
  try {
    Date.now = () => now() + 610000;
    render().panel.save();
    assert.equal(requests, 5);
    render().panel.editStops([a]);
    assert.equal(requests, 6);
    finish({ stops: [a], blocked_station: null, reachable: result.polyline, beyond_reserve: [] });
    await request;
    assert.equal(render().panel.saved, false);
    assert.equal(render().panel.preview, undefined);
  } finally { Date.now = now; }
  const b = { station_id: 'b' };
  render().panel.editStops([a, b]);
  const accepted = { stops: [a, b], reachable: result.polyline, beyond_reserve: [], blocked_station: null };
  finish(accepted);
  await request;
  for (const change of [p => p.moveStop(1, -1), p => p.editStops([a, { ...b, connector_id: 'other' }])]) {
    change(render().panel);
    assert.equal(render().panel.progress, accepted);
    finish({ stops: [], blocked_station: 'B', reachable: [], beyond_reserve: result.polyline });
    await request;
    assert.equal(render().panel.progress, accepted);
    assert.deepEqual(render().panel.manual, [a, b]);
    render().panel.restore();
  }
  render().panel.editStops([a]);
  finish({ ...accepted, stops: [a] });
  await request;
  const before = requests;
  render().panel.editStops([]);
  await request;
  assert.equal(requests, before);
  assert.equal(render().map.points, result.polyline);
  assert.equal(render().panel.progress, undefined);
  render().map.onSelect('a');
  render().panel.editStops([a]);
  const sent = requests;
  render().panel.close();
  finish({ ...accepted, stops: [a] });
  await request;
  assert.equal(requests, sent);
  assert.equal(render().sheet.position, 'closed');
  assert.equal(render().map.command.target, 'hold');
  assert.deepEqual(render().panel.manual, [a]);
  render().controls.list();
  assert.equal(render().sheet.position, 'collapsed');
  assert.equal(requests, sent);
});

test('summary accepts absent and nullable metrics but rejects malformed metrics', () => {
  const { tripSuggestionResponseSchema } = loadSource(trips('schemas/tripSuggestionResponse.ts'));
  const trip_summary = { initial_range_km: 45, direct_distance_km: null };
  const data = { suggestion_id: vehicleId, result: { mode: 'NEARBY', trip_summary,
    stations: [], corridor_stations: [], polyline: [] } };
  const valid = () => tripSuggestionResponseSchema.safeParse({ success: true, data }).success;
  assert.ok(valid());
  Object.assign(trip_summary, { soc_at_destination: null, remaining_range_km: null, direct_drive_time_min: null });
  assert.ok(valid());
  trip_summary.direct_drive_time_min = 'unknown';
  assert.equal(valid(), false);
});

test('extension uses two separate real lines, keeps unselected markers and ignores malformed geometry', () => {
  const a = { latitude: 21, longitude: 105 }, b = { latitude: 22, longitude: 106 };
  const s = { latitude: 23, longitude: 107, station_id: 's' };
  const input = { origin: a, destination: b, points: [a,b], extension: [b,s], previewStationId: 's',
    stations: [s, { ...s, station_id: 'other', longitude: 109 }] };
  const map = tripMapGeometry(input);
  assert.deepEqual(map.lines.map(l => l.id), ['route', 'extension']);
  assert.deepEqual(map.lines[1].shape.coordinates, [[106,22],[107,23]]);
  assert.equal(map.east, 107);
  assert.equal(map.markers.length, 4);
  assert.equal(tripMapGeometry({ ...input, extension: [b, { ...s, latitude: 95 }] }).lines.length, 1);
});

test('preview transport validates matching IDs, strips plan and never saves or ranks', async t => {
  const { axiosClient } = mocks['@/src/lib/api/axiosClient'];
  const polyline = [{ latitude: 21, longitude: 105 }, { latitude: 22, longitude: 106 }];
  const data = { suggestion_id: vehicleId, station_id: vehicleId, mode: 'NEARBY', segment: 'ORIGIN_TO_STATION',
    polyline, distance_km: 10, drive_time_min: 12, energy_feasible: true, total_distance_km: 10, total_drive_time_min: 12 };
  const post = t.mock.method(axiosClient, 'post', async () => ({ data: { data } }));
  await tripWorkflowService.stationPreview(vehicleId, 'NEARBY', vehicleId);
  assert.deepEqual(post.mock.calls[0].arguments.slice(0,2), ['/v1/suggestions/stations/route',
    { suggestion_id: vehicleId, station_id: vehicleId }]);
  await assert.rejects(tripWorkflowService.stationPreview(vehicleId, 'NEARBY', 'other'));
  Object.assign(data, { source: 'suggested', plan_id: 'not-for-saving', driving_minutes: 12, charging_minutes: 8,
    cost_vnd: 100, estimated_minutes: 20, destination_soc: .3, stops: [{ station_id: vehicleId, connector_id: vehicleId,
      driving_minutes: 5, distance_km: 4, arrival_soc: .2, departure_soc: .8, cost_vnd: 100, charging_minutes: 8 }] });
  const single = await tripWorkflowService.stationPreview(vehicleId, 'SINGLE_STOP_POSSIBLE', vehicleId, vehicleId);
  assert.equal(single.plan_id, undefined);
  assert.equal(post.mock.calls.at(-1).arguments[0], '/v1/trips/preview');
  await assert.rejects(tripWorkflowService.stationPreview(vehicleId, 'SINGLE_STOP_POSSIBLE', vehicleId, 'other'));
  data.polyline = [polyline[0], polyline[0]];
  await assert.rejects(tripWorkflowService.stationPreview(vehicleId, 'NEARBY', vehicleId));
  await assert.rejects(tripWorkflowService.stationPreview(vehicleId, 'MULTI_STOP_REQUIRED', vehicleId));
  assert.equal(post.mock.callCount(), 5);
});

test('automatic preview debounces, deduplicates, isolates keys, retries and stops at expiry', async t => {
  const { QueryClient } = require('@tanstack/react-query');
  const client = new QueryClient();
  const { ApiError } = loadSource(path.resolve(__dirname, '../src/lib/api/apiError.ts'));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100000 });
  const pending = [];
  t.mock.method(tripWorkflowService, 'stationPreview', (...args) =>
    new Promise((resolve, reject) => pending.push({ resolve, reject, args })));
  let i;
  const slots = [];
  mocks.react = {
    useState(value) {
      const k = i++;
      if (!(k in slots)) slots[k] = value;
      return [slots[k], next => { slots[k] = typeof next === 'function' ? next(slots[k]) : next; }];
    },
    useEffect(fn, deps) {
      const k = i++;
      if (slots[k]?.deps.every((d, j) => d === deps[j])) return;
      slots[k]?.cleanup?.();
      slots[k] = { deps, cleanup: fn() };
    },
  };
  mocks['@tanstack/react-query'] = { useQueryClient: () => client };
  const { useStationPreview } = loadSource(trips('hooks/useStationPreview.ts'));
  delete mocks.react;
  delete mocks['@tanstack/react-query'];
  const result = { mode: 'NEARBY', stations: ['a','b'].map(station_id => ({ station_id })) };
  const suggestion = { suggestion_id: 'one', result };
  const expiresAt = Date.now() + 600000;
  const render = (id, port, paused) => { i = 0; return useStationPreview({ suggestion, expiresAt }, id, port, paused); };
  const tick = async ms => { t.mock.timers.tick(ms); await new Promise(resolve => setImmediate(resolve)); };
  assert.equal(render('a').loading, true);
  render('a', undefined, true);
  await tick(500);
  assert.equal(pending.length, 0);
  render('a');
  await tick(300);
  render('b');
  await tick(399);
  assert.equal(pending.length, 0);
  await tick(1);
  render('b');
  render('a');
  await tick(400);
  render('b');
  await tick(400);
  assert.equal(pending.length, 2);
  pending[0].resolve('B');
  await tick(0);
  pending[1].resolve('A');
  await tick(0);
  assert.equal(render('b').data, 'B');
  assert.equal(render('b', undefined, true).data, 'B');
  await tick(400);
  assert.equal(pending.length, 2);
  render();
  render('a');
  await tick(0);
  assert.equal(render('a').data, 'A');
  assert.equal(pending.length, 2);
  suggestion.suggestion_id = 'two';
  render('a');
  await tick(400);
  pending[2].reject(new ApiError(503, 'error.suggestion-map-unavailable'));
  await tick(0);
  assert.ok(render('a').error);
  render('a').retry();
  render('a');
  await tick(400);
  pending[3].resolve('new');
  await tick(0);
  assert.equal(render('a').data, 'new');
  result.mode = 'SINGLE_STOP_POSSIBLE';
  render('a','p1');
  await tick(400);
  render('a','p2');
  await tick(400);
  assert.deepEqual(pending.slice(4).map(p => p.args[3]), ['p1','p2']);
  result.mode = 'MULTI_STOP_REQUIRED';
  render('a');
  await tick(400);
  assert.equal(pending.length, 6);
  result.mode = 'NEARBY';
  await tick(600000);
  assert.ok(render('b').error);
  assert.equal(render('b').retry, undefined);
  client.clear();
});

test('estimates use the last accepted station and retain every unique corridor marker', () => {
  const { estimateStations, candidateOrder } = loadSource(trips('utils/manualStations.ts'));
  const stations = [0, 1, 2, 2.1, null].map((longitude, i) => ({ station_id: String(i),
    station_name: 'S' + i, latitude: 0, longitude }));
  const stops = [stations[1], stations[2]];
  const estimates = estimateStations(stations, stops, stations[0], 20);
  assert.equal(estimates.get('3').from, 'S2');
  assert.deepEqual(candidateOrder(stations, estimates).map(s => s.station_id), ['3','4','0','1','2']);
  const props = { points: [], stations: [...stations, stations[0]], stops, estimates };
  const symbols = extra => tripMapGeometry({ ...props, ...extra }).markers.map(m => m.symbol);
  assert.deepEqual(symbols({}), ['≈', '1', '2', '⚡']);
  assert.deepEqual(symbols({ pendingStationId: '3' }), ['≈', '1', '2', '…']);
  assert.deepEqual(symbols({ rejectedStationId: '2' }), ['≈', '1', '×', '⚡']);
});

test('pending and rejected markers reuse GeoJSON without mutating the original bounds', () => {
  const { tripPath } = loadSource(trips('utils/tripMapGeometry.ts'));
  const points = [{latitude: 10, longitude: 105}, {latitude: 10, longitude: 106}];
  const path = tripPath({ points });
  const stations = [{station_id: 's', latitude: 10, longitude: 107}];
  const pending = tripMapGeometry({ points, stations, pendingStationId: 's' }, path);
  const rejected = tripMapGeometry({ points, stations, rejectedStationId: 's' }, path);
  assert.equal(pending.lines, rejected.lines);
  assert.equal(rejected.east, 107);
  assert.equal(path.pathBounds.east, 106);
  assert.equal(rejected.markers[0].symbol, '×');
});

function nativeFixture(name, react, overrides = {}) {
  const filename = trips('components/' + name + '.tsx');
  const mod = new Module(filename, module);
  const deps = {
    react, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'View', Platform: { OS:'android' }, PixelRatio: { getFontScale: () => 1 },
      StyleSheet: {create: styles => styles} },
    '@gorhom/bottom-sheet': {default: 'BottomSheet'},
    '@/constants/theme': {Colors: {light:{}}},
    '@/hooks/use-color-scheme': { useColorScheme: () => 'light' },
    '@/src/lib/logging/devLogger': {createDevLogger: () => ({debug() {}})},
    '../utils/tripMapGeometry': loadSource(trips('utils/tripMapGeometry.ts')),
  };
  mod.require = id => overrides[id] ?? deps[id] ?? new Proxy({}, { get: (_, key) => String(key) });
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX},
  }).outputText, filename);
  return mod.exports;
}

test('fixed sheet sizes constrain viewport and ignore late open/close callbacks', () => {
  const calls = [], settled = [], refs = [];
  let i, effect;
  const { TripResultsSheet } = nativeFixture('TripResultsSheet', {
    useRef: initial => refs[i++] ??= { current: initial },
    useLayoutEffect: fn => { effect = fn; },
  });
  const handle = { close: () => calls.push('close'), snapToIndex: n => calls.push(n) };
  function draw(position, visibleHeight = 0) {
    i = 0;
    const {props} = TripResultsSheet({position, visibleHeight, containerHeight:800,
      onSettled: p => settled.push(p)});
    refs[0].current = handle;
    effect();
    return props;
  }
  draw('closed');
  const list = draw('collapsed');
  assert.equal(list.index, -1);
  assert.deepEqual(list.snapPoints, ['50%', '60%']);
  assert.equal(list.enableContentPanningGesture, false);
  assert.equal(list.enableHandlePanningGesture, false);
  assert.equal(list.children.props.style.height, 400 - list.handleStyle.height);
  list.onChange(0,400);
  assert.equal(draw('collapsed',399).children.props.style.height,375);
  const detail = draw('expanded',480);
  assert.equal(detail.children.props.style.height,456);
  let closing;
  const {TripResultsPanel} = nativeFixture('TripResultsPanel', {
    useMemo: fn => fn(), useState: v => [v],
  }, {
    '@tanstack/react-query': {useQueryClient: () => ({})}, 'expo-router': {useRouter: () => ({})},
    '@/src/constants/theme': {spacing:{},typography:{},radius:{}},
    '../constants/tripCopy': loadSource(trips('constants/tripCopy.ts')),
    '../utils/manualStations': loadSource(trips('utils/manualStations.ts')),
    '../utils/tripPlanActions': loadSource(trips('utils/tripPlanActions.ts')),
    '@gorhom/bottom-sheet': {BottomSheetFlatList:'List'},
  });
  const panel = TripResultsPanel({result:{mode:'MULTI_STOP_REQUIRED',corridor_stations:[],stations:[]},
    content:'stations',manual:[],close: () => { closing = draw('closed',480); }});
  panel.props.children[0].props.children.at(-1).props.onPress();
  detail.onChange(1,320);
  closing.onChange(-1,800);
  const reopened = draw('collapsed');
  closing.onClose();
  reopened.onChange(0,400);
  assert.deepEqual(calls,[0,1,'close',0]);
  assert.deepEqual(settled,['collapsed','closed','collapsed']);
});

test('padding changes and dismissal never replay fit commands', () => {
  const refs = [];
  let i, fits = 0;
  const {TripRouteMap} = nativeFixture('TripRouteMap.native', {
    memo: fn => fn, useMemo: fn => fn(), useEffect: fn => fn(),
    useRef: initial => refs[i++] ??= {current: initial},
    useState: v => [v === 'loading' ? 'ready' : v === 0 ? 800 : v],
  });
  refs[0] = { current: { fitBounds: () => fits++ } };
  const original = global.requestAnimationFrame;
  global.requestAnimationFrame = callback => callback();
  try {
    const draw = (command,bottomPadding) => {
      i = 0;
      const canvas = TripRouteMap({command,bottomPadding,topPadding:60,
        points:[{latitude:10,longitude:105},{latitude:11,longitude:106}]});
      canvas.type(canvas.props);
    };
    const fit = {target:'fit'};
    draw(fit,400);
    draw(fit,480);
    draw({target:'hold'},0);
    assert.equal(fits,1);
    draw({target:'fit'},0);
    assert.equal(fits,2);
  } finally { global.requestAnimationFrame = original; }
});
