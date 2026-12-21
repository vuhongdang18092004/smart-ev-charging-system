const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');

function load(relative, mocks = {}) {
  const filename = path.resolve(__dirname, '../src/features', relative);
  const source = new Module(filename, module);
  source.require = (id) => mocks[id] ?? require(id);
  source._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  return source.exports;
}

function setup(list = () => assert.fail('unexpected API call'), queryResult = {}) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const helpers = load('maps/hooks/useViewportStations.ts', {
    '../utils/distanceKm': load('maps/utils/distanceKm.ts'),
    react: { useMemo: (fn) => fn(), useState: () => [], useEffect: () => {} },
    '@tanstack/react-query': { useQueryClient: () => cache, useQuery: (options) => ({ options, ...queryResult }) },
    '@/src/features/stations/services/stationService': { stationService: { list } },
    '@/src/features/stations/utils/stationLocation': {
      hasStationCoordinates: ({ lat, lng }) => Number.isFinite(lat) && Math.abs(lat) <= 90
        && Number.isFinite(lng) && Math.abs(lng) <= 180,
    },
  });
  return { ...helpers, cache };
}

const viewport = { latitude: 21, longitude: 106, latitudeDelta: 0.1, longitudeDelta: 0.1 };
const inside = { id: 'inside', lat: 21, lng: 106 };
const buffered = { id: 'buffered', lat: 21.07, lng: 106 };
const next = { ...viewport, latitude: 21.17 };

function discovery({ locating = false, theme = 'light' } = {}) {
  const h = setup();
  const pushes = [], state = [];
  let index, locations = 0;
  const colors = { light: { surface: '#fff', tint: '#060' }, dark: { surface: '#111', tint: '#afa' } };
  const { StationDiscoveryScreen } = load('maps/screens/StationDiscoveryScreen.tsx', {
    react: {
      useEffect: () => {}, useRef: current => ({ current }), useCallback: fn => fn,
      useState(initial) {
        const i = index++;
        if (!(i in state)) state[i] = initial;
        return [state[i], value => { state[i] = value; }];
      },
    },
    'react-native': { Platform: { OS:'android' }, View: 'View', Pressable: 'Pressable', ActivityIndicator: 'Spinner',
      TextInput: 'Input', StyleSheet: { create: styles => styles } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-router': { useRouter: () => ({ push: route => pushes.push(route) }) },
    '@tanstack/react-query': { useQueryClient: () => h.cache },
    '@expo/vector-icons/Ionicons': 'Icon',
    '@/constants/theme': { Colors: colors },
    '@/hooks/use-color-scheme': { useColorScheme: () => theme },
    '@/components/themed-text': { ThemedText: 'Text' },
    '@/src/constants/theme': load('../constants/theme.ts'),
    '@/src/features/trips/services/tripGeocoding': {},
    '@/src/features/stations/components/StationCard': { StationCard: 'StationCard' },
    '@/src/components/base/BaseInput': { BaseInput: 'BaseInput' },
    '@/src/components/base/IconButton': { IconButton: 'IconButton' },
    '@/src/components/base/SectionHeader': { SectionHeader: 'SectionHeader' },
    '../utils/discoveryDiagnostics': { countDiscovery: () => {} },
    '../components/DiscoverySheet': { DiscoverySheet: 'Sheet', DiscoveryChip: 'Chip' },
    '../components/StationMapCanvas': 'Map',
    '../hooks/useCurrentPosition': { useCurrentPosition: () => ({
      locating, location: [106,21], locate: async () => { locations++; return [107,22]; },
    }) },
    '../hooks/useViewportStations': { ...h, useViewportStations: () => ({ stations: [inside], visible: [inside] }) },
  });
  function render() {
    index = 0;
    const [map, , overlay, sheet] = StationDiscoveryScreen().props.children;
    const [controls, preview] = overlay.props.children;
    const [gps, list] = controls.props.children;
    return { map, overlay, controls, gps, list, preview, sheet };
  }
  return { render, pushes, locations: () => locations, h, colors: colors[theme] };
}

for (const theme of ['light','dark']) {
  test('discovery shows two matching right-aligned icon controls in ' + theme, () => {
    const {render, colors} = discovery({theme});
    const {map, overlay, controls, gps, list} = render();
    assert.equal(map.type, 'Map');
    assert.equal(overlay.props.pointerEvents, 'box-none');
    assert.ok(!overlay.props.edges.includes('bottom'));
    assert.equal(overlay.props.style.right, 16);
    assert.equal(controls.props.pointerEvents, 'box-none');
    assert.equal(controls.props.style.alignSelf, 'flex-end');
    assert.equal(controls.props.style.flexDirection ?? 'column', 'column');
    assert.equal(controls.props.style.gap, 8);
    assert.equal(controls.props.children.length, 2);
    assert.deepEqual(gps.props.style,list.props.style);
    for (const [button, label, icon] of [[gps,'Vị trí của tôi','locate-outline'],[list,'Danh sách trạm sạc','list-outline']]) {
      assert.equal(button.type, 'Pressable');
      assert.equal(button.props.accessibilityRole, 'button');
      assert.equal(button.props.accessibilityLabel, label);
      const style = Object.assign({}, ...button.props.style);
      assert.deepEqual([style.width, style.height, style.borderRadius, style.backgroundColor], [48,48,16,colors.surface]);
      assert.equal(button.props.children.type, 'Icon');
      assert.deepEqual(button.props.children.props, {name:icon, size:24, color:colors.tint});
    }
  });
}

test('GPS focuses the returned location and clears selection without opening the list', async () => {
  const {render,pushes,locations} = discovery();
  render().map.props.onSelect(inside.id);
  const selected = render();
  assert.ok(selected.preview);
  selected.gps.props.onPress();
  await Promise.resolve();
  assert.equal(locations(),1);
  assert.deepEqual(pushes,[]);
  const focused = render();
  assert.equal(focused.map.props.selectedId,undefined);
  assert.deepEqual(focused.map.props.cameraTarget,{latitude:22,longitude:107,latitudeDelta:.08,longitudeDelta:.08});
});

test('list stays usable during GPS lookup and passes the current viewport and filters', () => {
  const {render,pushes,locations,h} = discovery({locating:true});
  const filters = {...h.defaultFilters,open:true};
  const chips = render().sheet.props.children.flatMap(group => group.props.children);
  const open = chips.flatMap(row => row.props.children).find(item => item?.props?.label === 'Đang hoạt động');
  open.props.onPress();
  render().sheet.props.apply();
  render().map.props.onRegionComplete(viewport);
  render().map.props.onSelect(inside.id);
  const {gps,list,preview} = render();
  assert.ok(preview);
  assert.equal(gps.props.disabled,true);
  assert.equal(gps.props.children.type,'Spinner');
  assert.ok(!list.props.disabled);
  assert.equal(pushes.length,0);
  list.props.onPress();
  assert.equal(locations(),0);
  assert.equal(pushes.length,1);
  assert.equal(pushes[0].pathname,'/station-list');
  assert.equal(pushes[0].params.location,'106,21');
  const scope = JSON.parse(pushes[0].params.scope);
  assert.deepEqual(scope.region,viewport);
  assert.deepEqual(scope.filters,filters);
  assert.ok(h.covers(scope.coverage,viewport));
});

test('VietMap uses longitude first and the list clips to the actual visible bounds', () => {
  const { cameraBounds, viewportRegion, sameRegion } = load('maps/utils/mapRegion.ts');
  const { ne, sw } = cameraBounds({ ...viewport, longitudeDelta: 0.2 });
  assert.deepEqual(ne, [106.1, 21.05]);
  assert.deepEqual(sw, [105.9, 20.95]);
  const region = viewportRegion([ne, sw]);
  assert.ok(sameRegion(region, { ...viewport, longitudeDelta: 0.2 }));
  assert.deepEqual(setup().visibleStations([inside, buffered], region), [inside]);
  assert.ok(sameRegion(region, { ...region, latitude: region.latitude + 1e-8 }));
  assert.ok(!sameRegion(region, { ...region, longitudeDelta: 0.1 }));
});

test('VietMap ignores invalid frames and distinguishes dateline crossings from world zoom', () => {
  const { viewportRegion } = load('maps/utils/mapRegion.ts');
  for (const bounds of [undefined, [], [[106, 21]], [[106, 21], [106, 21]], [[NaN, 21], [105, 20]]]) {
    assert.equal(viewportRegion(bounds), undefined);
  }
  const crossing = viewportRegion([[-179.9, 21.1], [179.9, 20.9]]);
  assert.equal(crossing.longitude, -180);
  assert.ok(Math.abs(crossing.longitudeDelta - 0.2) < 1e-6);
  assert.ok(setup().isTooWide(viewportRegion([[180, 80], [-180, -80]])));
});

test('loads every page with the same abort signal, deduplicates, and clips only the visible list', async () => {
  const signal = new AbortController().signal;
  const calls = [];
  const h = setup(async (actualSignal, params, criteria) => {
    assert.equal(actualSignal, signal);
    calls.push(params.page);
    assert.ok(criteria.north > buffered.lat);
    assert.deepEqual(criteria.statuses, ['open', 'maintenance']);
    assert.deepEqual(criteria.vehicle_categories, ['OTHER_EV', 'VINFAST']);
    assert.deepEqual(criteria.power_categories, ['AC', 'DC_ABOVE_180']);
    assert.equal(criteria.always_open, true);
    return { total_pages: 2, content: params.page === 0 ? [inside, buffered] : [inside] };
  });
  const coverage = h.bufferedCoverage(viewport);
  const filters = { ...h.defaultFilters, open: true, maintenance: true, always: true,
    vehicles: ['VINFAST', 'OTHER_EV'], powers: ['DC_ABOVE_180', 'AC'] };
  const map = h.useViewportStations({ region: viewport, coverage, filters }).options;
  const list = h.useViewportStations({ region: { ...viewport }, coverage, filters: {
    ...filters, powers: ['AC', 'DC_ABOVE_180'],
  } }).options;
  assert.deepEqual(map.queryKey, list.queryKey);
  const stations = await map.queryFn({ signal });
  assert.deepEqual(calls, [0, 1]);
  assert.deepEqual(stations, [inside, buffered]);
  assert.deepEqual(h.visibleStations(stations, viewport), [inside]);
});

test('same-filter fresh coverage can be reused and large viewports are excluded', () => {
  const h = setup();
  const coverage = h.bufferedCoverage(viewport);
  const smallPan = { ...viewport, latitude: 21.02 };
  const options = h.useViewportStations({ region: viewport, coverage, filters: h.defaultFilters }).options;
  assert.equal(h.covers(coverage, smallPan), true);
  assert.equal(h.covers(coverage, next), false);
  h.cache.setQueryData(options.queryKey, [inside]);
  assert.deepEqual(h.chooseCoverage(h.cache, smallPan, h.defaultFilters), coverage);
  assert.notDeepEqual(h.chooseCoverage(h.cache, smallPan, { ...h.defaultFilters, always: true }), coverage);
  const tooWide = { ...viewport, latitudeDelta: 12 };
  assert.equal(h.useViewportStations({ region: tooWide, coverage: tooWide, filters: h.defaultFilters }).options.enabled, false);
  const crossing = { ...viewport, longitude: 179.99 };
  assert.equal(h.visibleStations([{ ...inside, lng: -179.99 }], crossing).length, 1);
});

test('map and list share one in-flight request and a small pan reuses the completed request', async () => {
  let calls = 0;
  let resolve;
  const h = setup(() => { calls++; return new Promise((done) => { resolve = done; }); });
  const filters = h.defaultFilters;
  const coverage = h.bufferedCoverage(viewport);
  const options = h.useViewportStations({ region: viewport, coverage, filters }).options;
  const map = h.cache.fetchQuery(options);
  const list = h.cache.fetchQuery(options);
  assert.equal(calls, 1);
  resolve({ total_pages: 1, content: [inside] });
  assert.deepEqual(await Promise.all([map, list]), [[inside], [inside]]);
  const region = { ...viewport, latitude: 21.01 };
  const reused = h.chooseCoverage(h.cache, region, filters);
  await h.cache.fetchQuery(h.useViewportStations({ region, coverage: reused, filters }).options);
  assert.equal(calls, 1);
  h.cache.clear();
});

test('TanStack observers retain markers with 500, 1000 and 2000 ms delays and replace them on success', async () => {
  for (const delay of [500, 1000, 2000]) {
    let resolve;
    const h = setup(() => new Promise((done) => { resolve = done; }));
    const options = (region, filters = h.defaultFilters) => h.useViewportStations({
      region, coverage: h.bufferedCoverage(region), filters,
    }).options;
    h.cache.setQueryData(options(viewport).queryKey, [inside]);
    const observer = new QueryObserver(h.cache, options(viewport));
    const unsub = observer.subscribe(() => {});
    observer.setOptions(options(next));
    assert.deepEqual(observer.getCurrentResult().data, [inside]);
    assert.equal(observer.getCurrentResult().isPlaceholderData, true);
    const complete = observer.refetch({ cancelRefetch: false });
    await new Promise((done) => setTimeout(done, delay));
    assert.equal(observer.getCurrentResult().data[0].id, inside.id);
    resolve({ total_pages: 0, content: [] });
    assert.deepEqual((await complete).data, []);
    unsub();
    h.cache.clear();
  }
});

test('outdated request is aborted and changing filters does not show unfiltered markers', async () => {
  const signals = [];
  const h = setup((signal) => {
    signals.push(signal);
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const options = (region, filters = h.defaultFilters) => h.useViewportStations({
    region, coverage: h.bufferedCoverage(region), filters,
  }).options;
  h.cache.setQueryData(options(viewport).queryKey, [inside]);
  const observer = new QueryObserver(h.cache, options(viewport));
  const unsubscribe = observer.subscribe(() => {});
  observer.setOptions(options(next));
  assert.deepEqual(observer.getCurrentResult().data, [inside]);
  observer.setOptions(options(next, { ...h.defaultFilters, powers: ['AC'] }));
  assert.equal(signals.length, 2);
  assert.equal(signals[0].aborted, true);
  assert.equal(observer.getCurrentResult().data, undefined);
  unsubscribe();
  h.cache.clear();
});

test('a failed background query keeps its latest complete data and exposes the error', () => {
  const h = setup(undefined, { isError: true });
  const scope = { region: viewport, coverage: h.bufferedCoverage(viewport), filters: h.defaultFilters };
  h.cache.setQueryData(h.useViewportStations(scope).options.queryKey, [inside]);
  const failed = h.useViewportStations({ ...scope, region: next, coverage: h.bufferedCoverage(next) });
  assert.equal(failed.isError, true);
  assert.equal(failed.hasLoaded, true);
  assert.deepEqual(failed.stations, [inside]);
  assert.deepEqual(failed.visible, []);
});

test('distance, price and max-power sorts are deterministic and preserve actual VND', () => {
  const h = setup();
  const { sortStations } = load('maps/utils/discoveryList.ts', { '../hooks/useViewportStations': h });
  const currency = load('../lib/formatVnd.ts');
  const { formatStationPrice } = load('stations/utils/stationPrice.ts', { '@/src/lib/formatVnd': currency });
  const rows = [
    { ...inside, name: 'Z', max_power_kw: null, price_per_kwh: null },
    { ...buffered, name: 'B', max_power_kw: 120, price_per_kwh: 3900 },
    { ...inside, id: 'third', lng: 105.9, name: 'A', max_power_kw: 120, price_per_kwh: 3.86 },
  ];
  const ids = (sort, gps) => sortStations(rows, sort, gps).map(({ station }) => station.id);
  assert.deepEqual(ids('distance', [106, 21]), ['inside', 'buffered', 'third']);
  assert.deepEqual(ids('distance'), ['third', 'buffered', 'inside']);
  assert.deepEqual(ids('price'), ['third', 'buffered', 'inside']);
  assert.deepEqual(ids('power'), ['third', 'buffered', 'inside']);
  assert.equal(formatStationPrice(3900), '3,900 VNĐ/kWh');
  assert.equal(formatStationPrice(9900), '9,900 VNĐ/kWh');
  assert.equal(formatStationPrice(3.86), '3.86 VNĐ/kWh');
  assert.equal(currency.formatVnd(401097), '401,097 VNĐ');
});

test('selecting a marker only opens a preview, detail requires a separate press', () => {
  const { render, pushes } = discovery();
  assert.ok(!render().preview);
  render().map.props.onSelect(inside.id);
  const { preview, map } = render();
  assert.equal(map.props.selectedId, inside.id);
  assert.equal(preview.props.variant, 'preview');
  assert.equal(preview.props.station.id, inside.id);
  assert.deepEqual(pushes, []);
  preview.props.onDetail();
  assert.deepEqual(pushes, [{ pathname: '/stations/[id]', params: { id: inside.id } }]);
});
test('power filters distinguish AC and DC and reset changes only the draft until apply', () => {
  const { render, pushes, h } = discovery();
  const chips = () => render().sheet.props.children.flatMap(group => group.props.children)
    .flatMap(row => row.props.children).flat().filter(item => item?.type === 'Chip');
  const ac = () => chips().find(chip => chip.props.label === 'AC').props;
  assert.equal(ac().tone, 'chargingAC');
  assert.ok(chips().some(chip => chip.props.label.startsWith('DC') && chip.props.tone === 'chargingDC'));
  ac().onPress();
  assert.equal(ac().selected,true);
  render().list.props.onPress();
  assert.deepEqual(JSON.parse(pushes[0].params.scope).filters,h.defaultFilters);
  render().sheet.props.apply();
  render().sheet.props.reset();
  assert.equal(ac().selected,false);
  render().list.props.onPress();
  assert.deepEqual(JSON.parse(pushes[1].params.scope).filters.powers,['AC']);
  render().sheet.props.apply();
  render().list.props.onPress();
  assert.deepEqual(JSON.parse(pushes[2].params.scope).filters,h.defaultFilters);
});

test('freshness, invalidation and filter identity gate cached coverage reuse', async t => {
  const h = setup();
  t.after(()=>h.cache.clear());
  const filters=h.defaultFilters, coverage=h.bufferedCoverage(viewport);
  const smaller={...viewport,latitudeDelta:0.04,longitudeDelta:0.04};
  const {queryKey}=h.useViewportStations({region:viewport,coverage,filters}).options;
  h.cache.setQueryData(queryKey,[inside],{updatedAt:Date.now()-46000});
  assert.ok(h.needsRefresh(h.cache,coverage,filters));
  assert.notDeepEqual(h.chooseCoverage(h.cache,smaller,filters),coverage);
  h.cache.setQueryData(queryKey,[inside]);
  assert.deepEqual(h.chooseCoverage(h.cache,smaller,filters),coverage);
  assert.notDeepEqual(h.chooseCoverage(h.cache,smaller,{...filters,open:true}),coverage);
  await h.cache.invalidateQueries({queryKey,refetchType:'none'});
  assert.equal(h.freshCoverage(h.cache,coverage,filters),false);
  assert.notDeepEqual(h.chooseCoverage(h.cache,smaller,filters),coverage);
});

test('retain valid IDs across invalid duplicate coordinates and keep coincident stations distinct', async t=>{
  const h=setup(async()=>({total_pages:1,content:[inside,{...inside,lat:NaN},{...inside,id:'other'},
    {...inside,id:'bad',lng:181},{...inside,id:'',lat:21}]}));
  t.after(()=>h.cache.clear());
  const options=h.useViewportStations({region:viewport,coverage:viewport,filters:h.defaultFilters}).options;
  assert.deepEqual((await h.cache.fetchQuery(options)).map(s=>s.id),['inside','other']);
  assert.equal(h.visibleStations([{...inside,lng:106.05}],viewport).length,1);
  assert.ok(h.covers(viewport,{...viewport,latitude:21+1e-12}));
  assert.ok(!h.covers(viewport,{...viewport,longitude:106.0001}));
});

test('partial, inconsistent and failed pages never become confirmed cache entries', async t=>{
  for(const second of [null,{total_pages:1,content:[buffered]},{total_pages:2,content:[]},
    {total_pages:2,content:[inside]}]) {
    const h=setup(async (_,params)=>{
      if(params.page && !second) throw Error('ERR_NETWORK');
      return {page:params.page,total_elements:2,...(params.page ? second : {total_pages:2,content:[inside]})};
    });
    t.after(()=>h.cache.clear());
    const options=h.useViewportStations({region:viewport,coverage:viewport,filters:h.defaultFilters}).options;
    await assert.rejects(h.cache.fetchQuery(options));
    assert.equal(h.cache.getQueryData(options.queryKey),undefined);
    assert.equal(h.freshCoverage(h.cache,viewport,h.defaultFilters),false);
  }
});

test('late page after abort cannot start another GET',async t=>{
  const controller=new AbortController();
  let calls=0;
  const h=setup(async()=>{
    calls++;
    controller.abort();
    return {total_pages:2,content:[inside]};
  });
  t.after(()=>h.cache.clear());
  const options=h.useViewportStations({region:viewport,coverage:viewport,filters:h.defaultFilters}).options;
  await assert.rejects(options.queryFn({signal:controller.signal}));
  assert.equal(calls,1);
});

test('station updates reuse surface identity, annotation IDs and longitude-first coordinates',()=>{
  const refs=[];
  let slot=0;
  const {default:Canvas}=load('maps/components/StationMapCanvas.native.tsx',{
    react:{memo:fn=>fn,useCallback:fn=>fn,useMemo:fn=>fn(),useEffect:()=>{},useRef:v=>refs[slot++]??={current:v},
      useState:()=>['ready',()=>{}]},
    'react-native':{View:'View',StyleSheet:{absoluteFill:{},create:s=>s}},
    '@expo/vector-icons/Ionicons':'Icon',
    '@vietmap/vietmap-gl-react-native':{PointAnnotation:'Annotation',Camera:'Camera',MarkerView:'Marker'},
    '@/src/constants/theme':load('../constants/theme.ts'),
    '@/constants/theme':{Colors:{light:{}}},'@/hooks/use-color-scheme':{useColorScheme:()=> 'light'},
    '@/src/features/stations/utils/stationLocation':{hasStationCoordinates:s=>Number.isFinite(s.lat)},
    './VietMapSurface.native':{VietMapSurface:'Surface',useAnnotationBitmap:()=>null},
    '../utils/mapRegion':load('maps/utils/mapRegion.ts'),
    '../utils/discoveryDiagnostics':{countDiscovery:()=>{}},
  });
  const selections=[],bounds=[];
  const render=(stations,selectedId)=>{
    slot=0;
    return Canvas({stations,selectedId,initialRegion:viewport,onSelect:id=>selections.push(id),
      onRegionStart:()=>{},onRegionComplete:r=>bounds.push(r)});
  };
  const a=render([inside,buffered]);
  const b=render([buffered,inside,{...inside,id:'invalid',lat:NaN}],inside.id);
  assert.equal(a.type,b.type);
  assert.equal(a.key,b.key);
  const markers=b.props.children[1];
  assert.deepEqual(markers.map(m=>m.key),['buffered','inside']);
  const annotation=markers[1].type(markers[1].props);
  assert.equal(annotation.props.id,inside.id);
  assert.deepEqual(annotation.props.coordinate,[106,21]);
  annotation.props.onSelected();
  assert.deepEqual(selections,[inside.id]);
  const box=[[106.05,21.05],[105.95,20.95]];
  b.props.onBounds(box);
  b.props.onBounds(box);
  assert.equal(bounds.length,1);
  b.props.onRegionStart();
  b.props.onBounds(box);
  assert.equal(bounds.length,2,'idle after move must re-arm interrupted settle even at identical bounds');
});
