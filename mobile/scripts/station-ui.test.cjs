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
const { Tones } = mocks['@/constants/theme'] = load('constants/theme.ts');
mocks['@/src/constants/theme'] = load('src/constants/theme.ts');
const tree = node => React.isValidElement(node) ? [node, ...React.Children.toArray(node.props.children).flatMap(tree)] : [];
const all = (root, type) => tree(root).filter(n => n.type === type).map(n => n.props);
const find = (root, type) => all(root, type)[0];
const render = node => node.type(node.props);

mocks['@/src/constants/driverCopy'] = load('src/constants/driverCopy.ts');
mocks['@/src/lib/formatVnd'] = load('src/lib/formatVnd.ts');
mocks['../utils/stationPrice'] = feature('stations/utils/stationPrice.ts');
const { StationSummary, StationCard, FavoriteButton, stationPrice } = mocks['./StationCard'] =
  feature('stations/components/StationCard.tsx');
const { StationMetrics, ConnectorCard } = feature('stations/components/ConnectorCard.tsx');
const { IconButton } = load('src/components/base/IconButton.tsx');
const station = {
  id: '10000000-0000-4000-8000-000000000001', name: 'Trạm sạc đường dài '.repeat(6),
  address: 'Khu vực thử nghiệm '.repeat(6), lat: 21, lng: 105, status: 'open', max_power_kw: 150,
  is_24_7: true, price_per_kwh: 7000,
};
const contents = root => all(root,'ThemedText').map(t => [].concat(t.children).join('')).join(' ');

for (const theme of ['light','dark']) test('station identity, full address, tariff and air distance in ' + theme, () => {
  mode = theme;
  const body = StationSummary({ station, distance: 2.34 });
  const texts = all(body,'ThemedText');
  assert.equal(texts[0].children,station.name);
  assert.equal(texts[1].children,station.address);
  assert.equal(texts[0].numberOfLines,undefined);
  assert.equal(texts[2].style.color,Tones[theme].energy.foreground);
  assert.match(contents(body),/7,000 VNĐ\/kWh/);
  assert.match(contents(body),/150 kW/);
  assert.match(contents(body),/2,3 km · Đường chim bay từ vị trí của bạn/);
  assert.equal(all(body,'StatusBadge')[1].label,'24/7');
});

test('missing data does not imply free charging, distance, power, hours or an open station', () => {
  const body = StationSummary({ station: {} });
  assert.equal(find(body,'StatusBadge').label,'Chưa rõ trạng thái');
  assert.doesNotMatch(contents(body),/km|kW|24\/7|miễn phí/);
  assert.equal(stationPrice({ price_per_kwh: NaN }),'Chưa có giá sạc');
  assert.equal(stationPrice({ price_per_kwh: 0 }),'0 VNĐ/kWh');
  assert.equal(stationPrice({ price_per_kwh: 1234567.89 }),'1,234,567.89 VNĐ/kWh');
});

test('station statuses come from the station, never from port availability', () => {
  for (const [status,label] of Object.entries({open:'Đang mở',closed:'Đã đóng',maintenance:'Bảo trì',temporarily_closed:'Tạm đóng'})) {
    assert.equal(find(StationSummary({ station:{status} }),'StatusBadge').label,label);
  }
});

test('connector snapshot preserves code, connector name and independent status', () => {
  for (const [status,tone] of Object.entries({available:'success',occupied:'warning',maintenance:'danger',out_of_service:'danger',unknown:'neutral'})) {
    const card = ConnectorCard({ connector:{code:'P01',power_kw:22,connector_type_name:'CCS2',status},index:0 });
    assert.equal(find(card,'StatusBadge').tone,tone);
    assert.ok(find(card,'StatusBadge').label);
    assert.match(contents(card),/P01.*CCS2/);
    assert.doesNotMatch(contents(card),/Công suất định mức|22 kW/);
    assert.doesNotMatch(contents(card),/AC|DC/);
  }
  assert.doesNotMatch(contents(ConnectorCard({connector:{},index:1})),/0 kW/);
});

test('grid adapts to nine width and font combinations and uses only server max power', () => {
  const connectors = [{status:'available',power_kw:500},{status:'occupied'}];
  for (const width of [320,360,412]) for (const fontScale of [1,1.3,1.5]) {
    dimensions = { width,fontScale };
    const grid = StationMetrics({ station,connectors });
    assert.equal(grid.props.children[0].props.style.flexDirection === 'row',width >= 360 && fontScale === 1);
    assert.deepEqual(all(grid,'MetricTile').map(t => t.value),[2,1,150]);
  }
  assert.equal(all(StationMetrics({ station:{},connectors }),'MetricTile')[2].value,undefined);
});

test('preview and compact are single actions with full accessible identity', () => {
  for (const variant of ['compact','preview']) {
    let calls = 0;
    const card = StationCard({ station,variant,onDetail: () => calls++ });
    assert.equal(all(card,'Pressable').length,1);
    assert.ok(card.props.accessibilityLabel.includes(station.address));
    assert.equal(find(card,StationSummary).preview,variant === 'preview');
    card.props.onPress();
    assert.equal(calls,1);
  }
});

test('favorite, directions and details are independent, invalid coordinates hide directions', () => {
  const calls = [];
  const { StationResult } = feature('stations/components/StationResult.tsx',{
    'expo-router': { useRouter: () => ({push: route => calls.push(route)}) },
    '../utils/stationLocation': { hasStationCoordinates: s => !!s.lat, openStationDirections: s => calls.push(s.id) },
  });
  const card = render(StationResult({ station,onRemove: () => calls.push('remove') }));
  find(card,FavoriteButton).onPress();
  assert.deepEqual(calls,['remove']);
  find(card,'BaseButton').onPress();
  find(card,'IconButton').onPress();
  assert.deepEqual(calls,['remove',station.id,{ pathname:'/stations/[id]',params:{ id:station.id } }]);
  assert.equal(find(render(StationResult({ station:{} })),'BaseButton'),undefined);
});

test('hearts retain selection without redundant check, default IconButton still shows check', () => {
  for (const saved of [true,false]) {
    const heart = FavoriteButton({saved,name:'EV',onPress:noop});
    const button = IconButton(heart.props);
    assert.equal(button.props.accessibilityState.selected,saved);
    assert.deepEqual(all(button,'Icon').map(i => i.name),[saved ? 'heart' : 'heart-outline']);
    for (const flag of ['loading','disabled']) {
      const locked = IconButton({...heart.props,[flag]:true});
      assert.equal(locked.props.onPress,undefined);
      assert.equal(locked.props.disabled,true);
    }
  }
  assert.equal(all(IconButton({selected:true,icon:'car',onPress:noop}),'Icon').length,2);
});

test('rapid favorite taps dispatch once and release the guard after failure', async () => {
  const calls = [];
  const { useFavorites } = feature('favorites/hooks/useFavorites.ts',{
    '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => ({data:[station.id]}),
      useMutation: ({mutationFn}) => ({ mutateAsync: mutationFn }) },
    '@/src/lib/api/axiosClient': { axiosClient: { delete: async url => { calls.push(url); throw Error('offline'); } } },
  });
  const { toggle } = useFavorites('driver');
  await Promise.all([toggle(station.id),toggle(station.id)]);
  assert.deepEqual(calls,['/v1/favorites/'+station.id]);
  await toggle(station.id);
  assert.equal(calls.length,2);
});

// Minimal hook slots keep draft values between JSX renders, without mounting native controls.
function harness() {
  const state = [];
  let cursor;
  return {
    react: { ...hooks, useState(value) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof value === 'function' ? value() : value;
      return [state[index], next => { state[index] = next; }];
    } },
    screen(Component) { cursor = 0; return render(Component()); },
  };
}

test('search keeps draft separate, preserves cached rows on refresh and resets page on submit', () => {
  const h = harness();
  const defaults = {openOnly:false,freeParking:false,publicOnly:false};
  const store = {filters:defaults,setFilters: filters => { store.filters = filters; }};
  let key;
  const { StationSearchScreen } = feature('stations/screens/StationSearchScreen.tsx',{
    react:h.react, 'expo-router': {useLocalSearchParams: () => ({q:'EV'}),useRouter: () => ({})},
    '../hooks/useSearchPreset': {useSearchPreset:noop},
    '@/src/store/stationFilterStore': {useStationFilterStore: fn => fn(store),defaultStationFilters:defaults},
    '@/src/hooks/useApiResource': {useApiResource: k => {
      key = k;
      return {refreshing:true,retry:noop,resource:{status:'ready',data:{content:[station],total_pages:3,total_elements:21}}};
    }},
  });
  const screen = () => h.screen(StationSearchScreen);
  assert.equal(find(screen(),'StationResult').station,station);
  find(screen(),'DriverPagination').onChange(2);
  find(screen(),'BaseInput').onChangeText('  Hà Nội  ');
  assert.equal(find(screen(),'DriverPagination').page,2);
  assert.equal(key[1],'EV');
  find(screen(),'BaseInput').onSubmitEditing();
  assert.equal(find(screen(),'DriverPagination').page,0);
  assert.equal(key[1],'Hà Nội');
  find(screen(),'BaseInput').trailingAction.props.onPress();
  assert.equal(find(screen(),'BaseInput').value,'');
  assert.equal(key[1],'Hà Nội');
  const { StationFilterSheet } = feature('stations/components/StationFilterSheet.tsx',{
    '@/src/store/stationFilterStore':{defaultStationFilters:defaults},
  });
  const sheet = () => StationFilterSheet(find(screen(),'StationFilterSheet'));
  find(sheet(),'ChoiceChip').onPress();
  assert.equal(store.filters.openOnly,false);
  all(sheet(),'BaseButton')[1].onPress();
  assert.equal(store.filters.openOnly,true);
  all(sheet(),'BaseButton')[0].onPress();
  assert.equal(store.filters.openOnly,true);
  all(sheet(),'BaseButton')[1].onPress();
  assert.equal(store.filters.openOnly,false);
});

test('viewport results stay virtualized, preserve sorted distance and route on demand', () => {
  const pushes = [], rows = [{station,distance:3.5}];
  const { StationDiscoveryListScreen } = feature('maps/screens/StationDiscoveryListScreen.tsx',{
    'expo-router': { useRouter: () => ({ push: r => pushes.push(r) }), useLocalSearchParams: () => ({scope:'{}'}) },
    '@tanstack/react-query': { useQueryClient: () => ({getQueryData:noop}) },
    '../hooks/useViewportStations': { scopeSchema:{safeParse:data=>({success:true,data})},
      useViewportStations: () => ({visible:[station],ready:true,isSuccess:true}) },
    '../utils/discoveryList': { sortStations: () => rows },
  });
  const list = find(render(StationDiscoveryListScreen().props.children),'FlatList');
  assert.equal(list.data,rows);
  assert.equal(list.keyExtractor(rows[0]),station.id);
  const card = list.renderItem({item:rows[0]});
  assert.equal(card.props.distance,3.5);
  assert.equal(card.props.variant,'compact');
  assert.deepEqual(pushes,[]);
  card.props.onDetail();
  assert.equal(pushes[0].params.id,station.id);
});

for (const kind of ['review','report']) test(kind + ' validates selection, submits once and preserves wire payload', async () => {
  const h = harness(), calls = [], backs = [];
  const service = feature('stations/services/stationFeedbackService.ts',{
    '@/src/lib/api/axiosClient': { axiosClient:{ post: async (...args) => calls.push(args) } },
  });
  const { StationFeedbackScreen } = feature('stations/screens/StationFeedbackScreen.tsx',{
    react:h.react, 'react-native':{...native, Alert:{alert:noop}},
    'expo-router': {useLocalSearchParams: () => ({id:station.id,mode:kind}),
      useRouter: () => ({canGoBack:()=>true,back:()=>backs.push(true)})},
    '@tanstack/react-query': {useQueryClient:()=>({invalidateQueries:noop,cancelQueries:noop,setQueryData:noop})},
    '../utils/stationId':feature('stations/utils/stationId.ts'),
    '../constants/feedbackCopy':feature('stations/constants/feedbackCopy.ts'),
    '../hooks/useStationReviewStatus':{reviewStatusKey:noop,stationReviewsKey:noop,
      useStationReviewStatus:()=>({isSuccess:true,data:false})},
    '@/src/hooks/useApiResource':{useApiResource:()=>({resource:{status:'ready',data:{station}}})},
    '../services/stationFeedbackService':service,
  });
  const screen = () => h.screen(StationFeedbackScreen);
  const submit = () => all(screen(),'BaseButton').find(b=>b.icon==='send-outline');
  assert.ok(submit().disabled);
  find(screen(),'ChoiceChip').onPress();
  find(screen(),'BaseInput').onChangeText('  Test  ');
  const button = submit();
  assert.equal(button.disabled,false);
  button.onPress(); button.onPress();
  assert.equal(submit().loading,true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls,[['/stations/'+station.id+'/'+kind+'s',kind === 'report'
    ? {issue_type:'broken',note:'Test',media:[]} : {rating:1,comment:'Test',media:[]}]]);
  assert.deepEqual(backs,[true]);
});

test('station list ignores repeated and incomplete GPS params instead of crashing or inventing zero',()=>{
  let location;
  const {StationDiscoveryListScreen}=feature('maps/screens/StationDiscoveryListScreen.tsx',{
    'expo-router':{useRouter:()=>({}),useLocalSearchParams:()=>({scope:'{}',location})},
    '../hooks/useViewportStations':{scopeSchema:{safeParse:data=>({success:true,data})}},
  });
  const position=value=>{
    location=value;
    return StationDiscoveryListScreen().props.children.props.position;
  };
  assert.deepEqual(position('105.8,21'),[105.8,21]);
  assert.deepEqual(position('0,0'),[0,0]);
  assert.equal(position(['105.8,21','106,22']),undefined);
  assert.equal(position('105.8,'),undefined);
  assert.equal(position(' ,21'),undefined);
});
