const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');

const noop = () => {};
let mode = 'light';
let dimensions = { width: 360, fontScale: 1 };
const native = {
  Platform: { select: v => v.default }, StyleSheet: { create: v => v }, View: 'View', FlatList: 'FlatList', RefreshControl: 'RefreshControl',
  useWindowDimensions: () => dimensions, Switch: 'Switch', Pressable: 'Pressable',
};
const hooks = {
  useState: value => [value, noop], useRef: current => ({ current }), useEffect: fn => fn(),
  useMemo: fn => fn(), useCallback: fn => fn, useColorScheme: () => mode,
  useAuth: () => ({ state: { status: 'authenticated', user: { id: 'driver' } } }),
};
const mocks = {
  'react/jsx-runtime': require('react/jsx-runtime'), 'react-native': native, zod: require('zod'),
  '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Icon' },
};
function load(file, overrides = {}) {
  const filename = path.resolve(__dirname, '..', file);
  const mod = new Module(filename, module);
  mod.require = id => overrides[id] ?? mocks[id] ?? new Proxy(hooks, { get: (obj, key) => obj[key] ?? key });
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText, filename);
  return mod.exports;
}
const feature = (file, overrides) => load('src/features/' + file, overrides);
mocks['@/constants/theme'] = load('constants/theme.ts');
mocks['@/src/constants/theme'] = load('src/constants/theme.ts');
const tree = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(tree)] : [];
const all = (root, type) => tree(root).filter(n => n.type === type).map(n => n.props);
const find = (root, type) => all(root, type)[0];


mocks['@/src/constants/driverCopy'] = load('src/constants/driverCopy.ts');
mocks['@/src/lib/formatVnd'] = load('src/lib/formatVnd.ts');
const component = name => feature('trips/components/' + name + '.tsx');
mocks['../constants/tripCopy'] = feature('trips/constants/tripCopy.ts');
mocks['../utils/tripPlanActions'] = feature('trips/utils/tripPlanActions.ts');
mocks['../utils/manualStations'] = feature('trips/utils/manualStations.ts');
mocks['@gorhom/bottom-sheet'] = { BottomSheetFlatList: 'List', BottomSheetScrollView: 'Scroll' };
mocks['expo-router'] = { useRouter: () => ({}) };
mocks['@tanstack/react-query'] = { useQueryClient: () => ({}) };
const { JourneyMetrics } = mocks['./JourneyMetrics'] = component('JourneyMetrics');
const { TripSummaryCard } = component('TripSummaryCard');
const { ManualTimeline, RejectedLeg } = component('ManualTimeline');
const { TripResultsPanel } = component('TripResultsPanel');
const { StationPreviewDetails } = component('StationPreviewDetails');
const text = root => all(root,'ThemedText').map(p => [].concat(p.children).join('')).join(' ');
const summary = { initial_soc: 0, initial_range_km: 0, direct_distance_km: null };
const stations = ['Z', 'A'].map((id,i) => ({ station_id:id, station_name:id, rank:i+1, compatible_connectors:[] }));
const result = { mode:'MULTI_STOP_REQUIRED', stations:[], corridor_stations:stations, trip_summary:summary };
const manual = stations.map(s => ({ station_id:s.station_id, connector_id:'port-' + s.station_id }));
const stops = manual.map(s => ({ ...s, station_name:s.station_id, arrival_soc:0, departure_soc:.8 }));
const plan = { source:'manual', plan_id:'verified', distance_km:84.25, driving_minutes:80, charging_minutes:25,
  estimated_minutes:105, cost_vnd:12345678, destination_soc:.215, stops };
const progress = { stops, remaining_range_km:42, preview:null };
const panel = overrides => TripResultsPanel({ result, content:'itinerary', manual, progress, ...overrides });

for (const [key,title] of Object.entries({
  NEARBY:'Trạm sạc gần bạn', NO_CHARGE_REQUIRED:'Đủ pin để đến đích', SINGLE_STOP_POSSIBLE:'cần một lần sạc',
  MULTI_STOP_REQUIRED:'cần nhiều điểm sạc', INSUFFICIENT_INITIAL_RANGE:'Pin chưa vượt', NO_FEASIBLE_SINGLE_STOP:'Chưa có phương án',
})) test('compact and expanded summary ' + key, () => {
  for (mode of ['light','dark']) {
    let expanded = false;
    const draw = () => TripSummaryCard({result:{...result,mode:key},radius:10,count:0,expanded,
      origin:{address:'Nhà'},destination:{address:'Hồ Tây'},toggle:()=>{expanded=!expanded;}});
    assert.ok(text(draw()).includes(title));
    assert.doesNotMatch(text(draw()),/Nhà/);
    find(draw(),'Pressable').onPress();
    const body = draw();
    assert.match(text(body),/Nhà/);
    assert.equal(text(body).includes('Hồ Tây'), key !== 'NEARBY');
    assert.ok(!text(body).includes(key));
    assert.deepEqual(all(body,'MetricTile').map(p=>p.value),['0','0']);
    assert.doesNotMatch(text(body),/Tuyến gốc 0|NaN|undefined/);
  }
});

test('backend rank and selection survive rendering without pricing missing metrics', () => {
  let selected;
  const list = find(panel({content:'stations',manual:[],select:id=>{selected=id;},
    result:{...result,mode:'NEARBY',corridor_stations:[],stations}}),'List');
  assert.equal(list.data,stations);
  const card = item => { const node = list.renderItem({item}); return node.type(node.props); };
  assert.deepEqual(stations.map(s=>find(card(s),'StatusBadge').label),['#1','#2']);
  assert.equal(all(card(stations[0]),'MetricTile').length,0);
  const free = card({...stations[1],charge_time_min:null,estimated_cost_vnd:0});
  assert.equal(find(free,'MetricTile').value,'0 VNĐ');
  assert.equal(selected,undefined);
  find(free,'Pressable').onPress();
  assert.equal(selected,'A');
});

test('partial timeline keeps stop SOC distinct from confirmed destination SOC', () => {
  const draw = preview => ManualTimeline({manual,result,progress:{...progress,preview}});
  assert.doesNotMatch(text(draw(null)),/Pin tại B/);
  assert.match(text(draw(plan)),/Pin tại B · 21,5%/);
  assert.ok(all(draw(null),'StatusBadge').some(p=>p.label==='Pin đến 0%'));
});

test('move and remove preserve accepted pairs and lock during requests', () => {
  let move, edit;
  const buttons = busy => all(ManualTimeline({manual,result,progress,busy,
    moveStop:(...args)=>{move=args;},editStops:value=>{edit=value;}}),'IconButton');
  const actions = buttons(false);
  assert.equal(actions[0].disabled,true);
  actions[1].onPress();
  assert.deepEqual(move,[0,1]);
  actions[2].onPress();
  assert.deepEqual(edit,[manual[1]]);
  assert.ok(buttons(true).every(p=>p.disabled && p.accessibilityLabel));
});

test('verified totals distinguish driving, charging, duration and charging cost', () => {
  const tiles = all(JourneyMetrics({plan}),'MetricTile');
  assert.deepEqual(tiles.map(t=>t.value),['84,3','105','80','25',2,'21,5','12,345,678 VNĐ']);
  assert.equal(tiles.at(-1).label,'Tổng chi phí sạc');
  assert.equal(all(JourneyMetrics({plan:{...plan,charging_minutes:undefined}}),'MetricTile').length,6);
});

test('rejection keeps accepted stops visible and hides save until restored', () => {
  const rejected = {...progress,blocked_station:'Xa'};
  assert.match(text(RejectedLeg({rejected})),/Xa/);
  const buttons = args => all(panel(args),'BaseButton').filter(p=>p.label==='Lưu hành trình');
  const valid = {preview:plan,progress:{...progress,preview:plan}};
  assert.equal(buttons(valid).length,1);
  assert.equal(buttons({...valid,planExpired:true}).length,0);
  assert.equal(buttons({...valid,rejected}).length,0);
  assert.equal(buttons({}).length,0);
  assert.equal(buttons({...valid,result:{...result,mode:'SINGLE_STOP_POSSIBLE'}}).length,0);
  assert.equal(find(panel({...valid,rejected}),'ManualTimeline').manual,manual);
  assert.ok(all(panel({...valid,saving:true,busy:true}),'BaseButton').some(p=>p.loading && p.disabled));
});

test('expired plan retains stops without presenting the destination as confirmed', () => {
  const props = { result, manual, count:2, progress:{...progress,preview:plan}, expired:true, expanded:true };
  for (const body of [TripSummaryCard(props),ManualTimeline(props)]) {
    assert.match(text(body),/hết hiệu lực/);
    assert.doesNotMatch(text(body),/Có thể đến đích|Đủ pin đến đích|Pin tại B/);
  }
  assert.equal(all(ManualTimeline(props),'IconButton').length,6);
});

test('direct summary prioritizes destination SOC even at zero and omits missing SOC', () => {
  const draw = soc => text(TripSummaryCard({result:{...result,mode:'NO_CHARGE_REQUIRED',
    trip_summary:{...summary,direct_distance_km:12,direct_drive_time_min:35,soc_at_destination:soc}}}));
  assert.match(draw(0),/12 km · Pin đến đích 0%/);
  assert.doesNotMatch(draw(null),/Pin đến đích/);
});

test('preview retry belongs to the failed request and never runs during rendering', () => {
  let attempts = 0;
  const root = StationPreviewDetails({state:{error:'Mất mạng',retry:()=>attempts++}});
  assert.equal(attempts,0);
  find(root,'BaseButton').onPress();
  assert.equal(attempts,1);
});

test('direct preview expires without losing a separate valid manual plan',()=>{
  const direct=panel({result:{...result,mode:'NO_CHARGE_REQUIRED'},manual:[],content:'stations',sessionExpired:true});
  const header=find(direct,'List').ListHeaderComponent;
  assert.equal(all(header,'BaseButton').find(b=>b.label.includes('đi thẳng')).disabled,true);
  assert.match(text(header),/hết hạn/);
  const valid=panel({sessionExpired:true,progress:{...progress,preview:plan},preview:plan});
  assert.ok(all(valid,'BaseButton').some(b=>b.label==='Lưu hành trình'&&!b.disabled));
});
